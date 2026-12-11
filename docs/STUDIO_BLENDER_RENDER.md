# ROOM AI STUDIO — local photorealistic rendering

ROOM AI STUDIO keeps its interactive Three.js viewport for editing. For a higher-fidelity final image it can export the complete current 3D scene as a GLB and package it with a ready-to-run Blender Cycles script.

## Why this workflow is local

- Blender and its Cycles renderer are free and open source.
- Rendering runs on the user's own computer; this project does not send room geometry to a paid render service.
- The script attempts to use a supported local GPU and safely falls back to CPU.
- The ZIP includes the GLB scene, Python render script, Windows helper and Czech quick-start guide.
- The exported GLB includes the room geometry, furniture, custom objects and imported GLB models. The editor grid and selection outline are excluded.

## User workflow

1. Open ROOM AI STUDIO and switch to the 3D view.
2. Select **Blender** in the viewport toolbar to download the project render ZIP.
3. Extract the ZIP and install Blender 4.2 LTS or newer.
4. On Windows, drag `room.glb` onto `render_room_cycles.bat`. On macOS/Linux, run:

   ```bash
   blender --background --python render_room_cycles.py -- room.glb room-render.png
   ```

5. The script produces a 1920 × 1440 PNG and an editable `.blend` file. Defaults are 128 Cycles samples with denoising.

The script tries NVIDIA OptiX/CUDA, AMD HIP, Apple Metal and Intel oneAPI in turn. When none is available, it uses CPU rendering.

## Optional free HDRI lighting

For a more natural environment, download a CC0 HDRI from [Poly Haven](https://polyhaven.com/hdris) or [ambientCG](https://ambientcg.com/), place it beside `room.glb`, and name it `studio_ambient.hdr` or `studio_ambient.exr`. The script detects either file automatically.

## Scope and limitations

This is an offline/local render workflow, not an in-browser path tracer. The live editor remains responsive and uses its existing Three.js/WebGL renderer. The GLB render export is limited to 100 MB to avoid excessive browser memory use. A render still depends on the local Blender installation and compatible CPU/GPU drivers. Hands-on validation on the user's machine remains a release QA task.
