const encoder = new TextEncoder();
const MAX_GLB_BYTES = 100 * 1024 * 1024;
const MAX_TOTAL_BYTES = 120 * 1024 * 1024;

export const BLENDER_CYCLES_RENDER_SCRIPT = String.raw\`"""Render a ROOM AI STUDIO GLB with Blender Cycles.

Usage:
  blender --background --python render_room_cycles.py -- room.glb [render.png]
"""

import sys
from pathlib import Path

import bpy
from mathutils import Vector


def arguments():
    if "--" not in sys.argv:
        raise SystemExit(
            "Usage: blender --background --python render_room_cycles.py -- room.glb [render.png]"
        )
    values = sys.argv[sys.argv.index("--") + 1 :]
    if not values:
        raise SystemExit("Missing input GLB file.")
    source = Path(values[0]).expanduser().resolve()
    output = (
        Path(values[1]).expanduser().resolve()
        if len(values) > 1
        else source.with_name(source.stem + "-render.png")
    )
    if not source.is_file():
        raise SystemExit("GLB file not found: " + str(source))
    return source, output


def set_cycles_device(scene):
    scene.cycles.device = "CPU"
    try:
        preferences = bpy.context.preferences.addons["cycles"].preferences
        for device_type in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
            try:
                preferences.compute_device_type = device_type
                preferences.get_devices()
                devices = list(preferences.devices)
                accelerators = [device for device in devices if device.type != "CPU"]
                if not accelerators:
                    continue
                for device in devices:
                    device.use = device in accelerators
                scene.cycles.device = "GPU"
                print("ROOM AI STUDIO: Cycles GPU device:", device_type)
                return "GPU"
            except Exception:
                continue
    except Exception:
        pass
    print("ROOM AI STUDIO: using Cycles CPU fallback")
    return "CPU"


def aim_at(obj, target):
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()


def add_area_light(name, location, target, energy, size, color):
    data = bpy.data.lights.new(name=name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    aim_at(obj, target)
    return obj


def create_world(source):
    world = bpy.data.worlds.new("ROOM AI STUDIO · studio environment")
    world.use_nodes = True
    nodes = world.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputWorld")
    background = nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (0.34, 0.39, 0.43, 1.0)
    background.inputs["Strength"].default_value = 0.32
    world.node_tree.links.new(background.outputs["Background"], output.inputs["Surface"])

    # Optional free CC0 HDRI: place a file beside the GLB and name it
    # studio_ambient.hdr or studio_ambient.exr.
    hdri_path = next(
        (
            candidate
            for candidate in (
                source.with_name("studio_ambient.exr"),
                source.with_name("studio_ambient.hdr"),
            )
            if candidate.is_file()
        ),
        None,
    )
    if hdri_path:
        try:
            image = bpy.data.images.load(str(hdri_path), check_existing=True)
            environment = nodes.new("ShaderNodeTexEnvironment")
            environment.image = image
            world.node_tree.links.new(environment.outputs["Color"], background.inputs["Color"])
            background.inputs["Strength"].default_value = 0.55
            print("ROOM AI STUDIO: loaded HDRI:", str(hdri_path))
        except Exception as error:
            print("ROOM AI STUDIO: HDRI could not be loaded:", error)
    bpy.context.scene.world = world


def main():
    source, output = arguments()
    output.parent.mkdir(parents=True, exist_ok=True)

    # Start with a clean file so default Blender objects never appear in the render.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))

    scene = bpy.context.scene
    meshes = [obj for obj in scene.objects if obj.type == "MESH"]
    if not meshes:
        raise SystemExit("The GLB contains no renderable mesh objects.")

    corners = [
        obj.matrix_world @ Vector(corner)
        for obj in meshes
        for corner in obj.bound_box
    ]
    minimum = Vector(tuple(min(point[axis] for point in corners) for axis in range(3)))
    maximum = Vector(tuple(max(point[axis] for point in corners) for axis in range(3)))
    center = (minimum + maximum) * 0.5
    dimensions = maximum - minimum
    span = max(dimensions.x, dimensions.y, dimensions.z, 1.0)

    # The camera looks into the room from its open/front side, slightly above.
    camera_data = bpy.data.cameras.new("ROOM AI STUDIO · render camera")
    camera = bpy.data.objects.new("ROOM AI STUDIO · render camera", camera_data)
    scene.collection.objects.link(camera)
    camera.location = center + Vector((span * 1.15, span * 1.55, span * 0.95))
    aim_at(camera, center)
    camera_data.lens = 38
    camera_data.clip_start = 0.05
    camera_data.clip_end = span * 20
    scene.camera = camera

    create_world(source)
    scale = (span / 6.0) ** 2
    add_area_light(
        "Soft key · front window",
        center + Vector((span * 0.2, span * 0.8, span * 1.8)),
        center,
        1650 * scale,
        span * 1.1,
        (1.0, 0.86, 0.72),
    )
    add_area_light(
        "Soft fill · side",
        center + Vector((-span * 1.3, span * 0.2, span * 1.1)),
        center,
        950 * scale,
        span * 0.9,
        (0.72, 0.83, 1.0),
    )
    add_area_light(
        "Ceiling bounce",
        center + Vector((0, -span * 0.2, span * 2.0)),
        center,
        1250 * scale,
        span * 1.0,
        (1.0, 0.96, 0.88),
    )
    add_area_light(
        "Rim · rear",
        center + Vector((span * 0.7, -span * 0.85, span * 1.15)),
        center,
        650 * scale,
        span * 0.75,
        (0.78, 0.88, 1.0),
    )

    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.preview_samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1440
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.film_transparent = False
    scene.render.filepath = str(output)
    scene.render.threads_mode = "AUTO"
    scene.render.use_file_extension = True

    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
    except Exception:
        pass

    device = set_cycles_device(scene)
    blend_path = output.with_suffix(".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print("ROOM AI STUDIO: rendering with Cycles on", device)
    print("ROOM AI STUDIO: samples=128, denoising=on, resolution=1920x1440")
    bpy.ops.render.render(write_still=True)
    print("ROOM AI STUDIO: image saved to", str(output))
    print("ROOM AI STUDIO: editable Blender project saved to", str(blend_path))


if __name__ == "__main__":
    main()
\`;

const WINDOWS_BATCH = String.raw\`@echo off
setlocal
if "%~1"=="" (
  echo Drag room.glb onto this file to render it with Blender Cycles.
  pause
  exit /b 1
)
set "BLENDER_EXE=blender"
where blender >nul 2>nul
if errorlevel 1 (
  set "BLENDER_EXE="
  for /d %%D in ("%ProgramFiles%\\Blender Foundation\\Blender*") do (
    if exist "%%~fD\\blender.exe" set "BLENDER_EXE=%%~fD\\blender.exe"
  )
)
if not defined BLENDER_EXE (
  echo Blender was not found. Install Blender or add blender.exe to PATH.
  pause
  exit /b 1
)
"%BLENDER_EXE%" --background --python "%~dp0render_room_cycles.py" -- "%~f1" "%~dpn1-render.png"
if errorlevel 1 echo Rendering failed. See the messages above.
pause
\`;

const README = String.raw\`ROOM AI STUDIO — BEZPLATNÝ FOTOREALISTICKÝ RENDER
====================================================

Obsah balíčku
-------------
- room.glb                 Kompletní 3D místnost a rozmístěný nábytek.
- render_room_cycles.py    Automatické nastavení scény a render přes Blender Cycles.
- render_room_cycles.bat   Pomocné spuštění ve Windows (přetáhni na něj room.glb).
- README.txt               Tento návod.

Co potřebuješ
-------------
Blender 4.2 LTS nebo novější. Blender je bezplatný a open-source.
https://www.blender.org/download/

Jak vyrenderovat ve Windows
---------------------------
1. Rozbal celý ZIP do jedné složky.
2. Nainstaluj Blender.
3. Přetáhni soubor room.glb na render_room_cycles.bat.
4. Výsledek se uloží jako room-render.png. Vedle něj se uloží také
   room-render.blend, který můžeš dále upravovat v Blenderu.

Jak vyrenderovat v macOS nebo Linuxu
------------------------------------
Otevři terminál v rozbalené složce a spusť:

  blender --background --python render_room_cycles.py -- room.glb room-render.png

Render běží lokálně. Skript se pokusí automaticky využít kompatibilní GPU
(NVIDIA OptiX/CUDA, AMD HIP, Apple Metal nebo Intel oneAPI). Pokud GPU není
dostupné, použije CPU. CPU může renderovat pomaleji, ale nevyžaduje placenou
službu ani účet.

Jak získat ještě realističtější světlo
--------------------------------------
Volitelně si stáhni bezplatné CC0 HDRI prostředí z:
- https://polyhaven.com/hdris
- https://ambientcg.com/

Umísti HDRI soubor vedle room.glb a pojmenuj ho studio_ambient.hdr
nebo studio_ambient.exr. Skript ho automaticky načte jako světelné prostředí.
CC0 zdroje lze používat i v komerčních projektech; zkontroluj licenci
konkrétního staženého souboru.

Výchozí render
--------------
- Blender Cycles path tracing
- 128 vzorků, zapnutý denoising
- 1920 × 1440 px
- automatická volba GPU s bezpečným CPU fallbackem
- výstupní PNG a editovatelný .blend projekt

Poznámka
--------
V ROOM AI STUDIO dál pracuješ v rychlém interaktivním 3D editoru.
Fotorealistický render se počítá samostatně v bezplatném Blenderu na tvém PC.
Není potřeba placený renderovací server, předplatné ani renderovací kredity.
\`;

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

export function studioRenderPackCrc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

type PackFile = { name: string; data: Uint8Array };

function makeZip(files: PackFile[]) {
  const localRecords: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let localOffset = 0;
  let centralSize = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = file.data;
    const crc = studioRenderPackCrc32(data);
    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x0021, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    localRecords.push(local);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x0021, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    central.set(name, 46);
    centralRecords.push(central);

    localOffset += local.length;
    centralSize += central.length;
  }

  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const result = new Uint8Array(localOffset + centralSize + end.length);
  let offset = 0;
  for (const record of localRecords) { result.set(record, offset); offset += record.length; }
  for (const record of centralRecords) { result.set(record, offset); offset += record.length; }
  result.set(end, offset);
  return result;
}

export function encodeStudioRenderPackZip(glb: Uint8Array) {
  if (!(glb instanceof Uint8Array) || glb.byteLength < 12 || glb.byteLength > MAX_GLB_BYTES) {
    throw new Error("Exportovaná 3D scéna musí mít velikost do 100 MB.");
  }
  const header = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== glb.byteLength) {
    throw new Error("3D scéna nemá platný GLB 2.0 formát.");
  }
  const files: PackFile[] = [
    { name: "room.glb", data: glb },
    { name: "render_room_cycles.py", data: encoder.encode(BLENDER_CYCLES_RENDER_SCRIPT) },
    { name: "render_room_cycles.bat", data: encoder.encode(WINDOWS_BATCH) },
    { name: "README.txt", data: encoder.encode(README) },
  ];
  const total = files.reduce((sum, file) => sum + file.data.byteLength, 0);
  if (total > MAX_TOTAL_BYTES) throw new Error("Renderovací balíček překračuje limit 120 MB.");
  return makeZip(files);
}
