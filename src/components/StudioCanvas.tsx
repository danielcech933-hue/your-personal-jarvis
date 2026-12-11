import { useEffect, useRef, useState } from 'react';
import { buildRoomScene } from '@/lib/room-scene';
import { presetLayout, type FurnitureId } from '@/lib/room-layout';
import { buildCustomStudioModel } from '@/lib/studio-geometry';
import { type StudioLayout } from '@/lib/studio-layout';
import type * as Three from 'three';
import { loadPrivateStudioAsset, type AuthSession } from '@/lib/supabase-rest';
import { cameraPresetPosition, type CameraPreset } from '@/lib/studio-spatial';
import { getStudioWallSections, studioWallLength, type StudioWall } from '@/lib/studio-architecture';

type Props = { layout: StudioLayout; session: AuthSession | null; captureRef: React.MutableRefObject<(() => void) | null>; exportRenderPackRef: React.MutableRefObject<(() => Promise<Uint8Array>) | null>; showAllWalls: boolean; selectedId: string | null; onSelect: (id: string | null) => void; onMove: (id: string, x: number, z: number) => void; onMoveStart?: () => void; onMoveEnd?: () => void; snapToGrid?: boolean; gridStep?: number; cameraPreset?: CameraPreset; mode: 'orbit' | 'move'; view: number };
export function StudioCanvas(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props); latest.current = props;
  const refresh = useRef<(() => void) | null>(null);
  const reset = useRef<(() => void) | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { refresh.current?.(); }, [props.layout, props.selectedId, props.showAllWalls]);
  useEffect(() => { reset.current?.(); }, [props.view]);
  useEffect(() => {
    const candidate = host.current; if (!candidate) return;
    const element: HTMLDivElement = candidate;
    let disposed = false; let rebuildVersion = 0; let cleanup = () => {};
    void (async () => {
      const T = await import('three');
      const { OrbitControls } = await import('three/addons/controls/OrbitControls.js');
      if (disposed) return;
      const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
      renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = T.SRGBColorSpace;
      element.appendChild(renderer.domElement);
      const scene = new T.Scene(); scene.background = new T.Color(0x20242a);
      const camera = new T.PerspectiveCamera(42, 1, .1, 100);
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.maxPolarAngle = Math.PI / 2 - .03; controls.minDistance = 3; controls.maxDistance = 45; controls.target.set(0, .65, 0);
      const resetCamera = () => { const dimension = Math.max(latest.current.layout.roomWidth ?? 6.4, latest.current.layout.roomDepth ?? 2.5); camera.position.set(...cameraPresetPosition(latest.current.cameraPreset ?? 'default', dimension)); controls.target.set(0,.65,0); controls.update(); render(); };
      scene.add(new T.HemisphereLight(0xe6efff, 0x77716a, 2.5));
      const light = new T.DirectionalLight(0xffefd8, 3); light.position.set(2,7,4); light.castShadow = true; light.shadow.mapSize.set(1024,1024); light.shadow.camera.left = -8; light.shadow.camera.right = 8; light.shadow.camera.top = 8; light.shadow.camera.bottom = -8; scene.add(light);
      let room: Three.Group | null = null;
      const selectionRef: { current: Three.BoxHelper | null } = { current: null };
      const objects = new Map<string, Three.Object3D>();
      const wallObjects = new Map<string, Three.Object3D>();
      const wallTextures = new Map<string, Three.Texture>();
      const floorTextures = new Map<string, Three.Texture>();
      const createFloorTexture = (kind: NonNullable<StudioLayout['floorMaterial']>) => {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const context = canvas.getContext('2d');
        if (!context) return null;
        const random = (seed: number) => {
          let value = seed >>> 0;
          return () => {
            value = (value * 1664525 + 1013904223) >>> 0;
            return value / 4294967296;
          };
        };
        const rand = random(kind.length * 313 + 17);
        if (kind === 'oak') {
          context.fillStyle = '#c9b9a2';
          context.fillRect(0, 0, 512, 512);
          for (let row = 0; row < 8; row += 1) {
            const y = row * 64;
            const offset = row % 2 ? -64 : 0;
            for (let column = -1; column < 5; column += 1) {
              const x = column * 128 + offset;
              const shade = Math.round(178 + rand() * 42);
              context.fillStyle = `rgb(${shade} ${shade - 22} ${shade - 43})`;
              context.fillRect(x + 2, y + 2, 124, 60);
              context.strokeStyle = 'rgba(80,54,31,.18)';
              for (let grain = 0; grain < 5; grain += 1) {
                const gy = y + 8 + rand() * 48;
                context.beginPath();
                context.moveTo(x + 5, gy);
                context.bezierCurveTo(x + 36, gy - 4, x + 84, gy + 4, x + 122, gy);
                context.stroke();
              }
              context.strokeStyle = 'rgba(255,255,255,.16)';
              context.strokeRect(x + 3, y + 3, 122, 58);
            }
          }
        } else if (kind === 'tile') {
          context.fillStyle = '#d1cdc4';
          context.fillRect(0, 0, 512, 512);
          for (let row = 0; row < 4; row += 1) {
            for (let column = 0; column < 4; column += 1) {
              const shade = Math.round(218 + rand() * 18);
              context.fillStyle = `rgb(${shade} ${shade - 2} ${shade - 8})`;
              context.fillRect(column * 128 + 3, row * 128 + 3, 122, 122);
              context.strokeStyle = 'rgba(255,255,255,.2)';
              context.strokeRect(column * 128 + 7, row * 128 + 7, 114, 114);
            }
          }
        } else {
          const image = context.createImageData(512, 512);
          for (let i = 0; i < image.data.length; i += 4) {
            const shade = kind === 'concrete' ? Math.round(155 + rand() * 70) : Math.round(172 + rand() * 48);
            image.data[i] = shade;
            image.data[i + 1] = shade;
            image.data[i + 2] = shade;
            image.data[i + 3] = 255;
          }
          context.putImageData(image, 0, 0);
          if (kind === 'carpet') {
            context.fillStyle = 'rgba(60,60,60,.09)';
            for (let i = 0; i < 1800; i += 1) {
              const x = rand() * 512;
              const y = rand() * 512;
              context.fillRect(x, y, 1, 1);
            }
          }
        }
        const texture = new T.CanvasTexture(canvas);
        texture.colorSpace = T.SRGBColorSpace;
        texture.wrapS = T.RepeatWrapping;
        texture.wrapT = T.RepeatWrapping;
        texture.repeat.set(kind === 'tile' ? 1.4 : 2.4, kind === 'tile' ? 1.4 : 2.4);
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate = true;
        return texture;
      };
      for (const kind of ['oak', 'tile', 'concrete', 'carpet'] as const) {
        const texture = createFloorTexture(kind);
        if (texture) floorTextures.set(kind, texture);
      }
      const createWallTexture = (kind: StudioWall['material']) => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const context = canvas.getContext('2d');
        if (!context) return null;
        const random = (seed: number) => {
          let value = seed >>> 0;
          return () => {
            value = (value * 1664525 + 1013904223) >>> 0;
            return value / 4294967296;
          };
        };
        const rand = random(kind.length * 971 + 61);
        context.fillStyle = '#d5d2cb';
        context.fillRect(0, 0, 256, 256);
        if (kind === 'brick') {
          context.fillStyle = '#eee9df';
          context.fillRect(0, 0, 256, 256);
          const brickColors = ['#b5aaa0', '#c4b8aa', '#a99b8f', '#d0c4b6', '#b9afa6'];
          for (let row = 0; row < 8; row += 1) {
            const y = row * 32;
            const offset = row % 2 ? -32 : 0;
            for (let column = -1; column < 5; column += 1) {
              const x = column * 64 + offset;
              context.fillStyle = brickColors[Math.floor(rand() * brickColors.length)]!;
              context.fillRect(x + 1, y + 1, 62, 30);
              context.fillStyle = 'rgba(255,255,255,.13)';
              context.fillRect(x + 2, y + 2, 60, 2);
            }
          }
        } else if (kind === 'wood') {
          for (let y = 0; y < 256; y += 1) {
            const shade = Math.round(160 + rand() * 62);
            context.fillStyle = `rgb(${shade} ${shade - 18} ${shade - 38})`;
            context.fillRect(0, y, 256, 1);
          }
          context.strokeStyle = 'rgba(77,48,25,.22)';
          for (let line = 0; line < 28; line += 1) {
            const y = rand() * 256;
            context.beginPath();
            context.moveTo(0, y);
            context.bezierCurveTo(75, y + rand() * 8 - 4, 170, y + rand() * 8 - 4, 256, y + rand() * 6 - 3);
            context.lineWidth = rand() * 1.8 + .35;
            context.stroke();
          }
        } else if (kind === 'concrete' || kind === 'plaster') {
          const image = context.createImageData(256, 256);
          for (let i = 0; i < image.data.length; i += 4) {
            const n = Math.round(kind === 'concrete' ? 166 + rand() * 54 : 214 + rand() * 30);
            image.data[i] = n;
            image.data[i + 1] = n;
            image.data[i + 2] = n;
            image.data[i + 3] = 255;
          }
          context.putImageData(image, 0, 0);
          if (kind === 'concrete') {
            context.strokeStyle = 'rgba(80,80,80,.11)';
            for (let mark = 0; mark < 40; mark += 1) {
              const x = rand() * 256;
              const y = rand() * 256;
              context.beginPath();
              context.arc(x, y, rand() * 2.2 + .3, 0, Math.PI * 2);
              context.stroke();
            }
          }
        }
        const texture = new T.CanvasTexture(canvas);
        texture.colorSpace = T.SRGBColorSpace;
        texture.wrapS = T.RepeatWrapping;
        texture.wrapT = T.RepeatWrapping;
        texture.repeat.set(2.2, 1.4);
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate = true;
        return texture;
      };
      for (const kind of ['plaster', 'brick', 'concrete', 'wood'] as const) {
        const texture = createWallTexture(kind);
        if (texture) wallTextures.set(kind, texture);
      }
      const disposeTree = (root: Three.Object3D) => root.traverse(node => { if (node instanceof T.Mesh) { node.geometry.dispose(); const materials = Array.isArray(node.material) ? node.material : [node.material]; materials.forEach(m => m.dispose()); } });
      const buildWallModel = (wall: StudioWall, openings: typeof latest.current.layout.openings) => {
        const length = studioWallLength(wall);
        const group = new T.Group();
        group.position.set(wall.start.x, 0, wall.start.z);
        group.rotation.y = -Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x);
        group.userData['studioWallId'] = wall.id;
        const roughness = wall.material === 'wood' ? .72 : wall.material === 'brick' ? .94 : wall.material === 'glass' ? .12 : wall.material === 'concrete' ? .96 : .88;
        const surfaceTexture = wallTextures.get(wall.material);
        const wallMaterial = new T.MeshStandardMaterial({
          color: wall.color,
          map: wall.material === 'glass' ? null : surfaceTexture ?? null,
          bumpMap: wall.material === 'glass' ? null : surfaceTexture ?? null,
          bumpScale: wall.material === 'brick' ? .025 : wall.material === 'concrete' ? .009 : wall.material === 'wood' ? .006 : .002,
          roughness,
          metalness: wall.material === 'glass' ? .08 : wall.material === 'wood' ? .02 : 0,
          transparent: wall.material === 'glass',
          opacity: wall.material === 'glass' ? .28 : 1,
          side: T.DoubleSide,
        });
        const trimMaterial = new T.MeshStandardMaterial({ color: wall.material === 'wood' ? 0x57402e : 0x454b4d, roughness: .58, metalness: .12 });
        const glassMaterial = new T.MeshPhysicalMaterial({
          color: 0xb9e8f4, roughness: .08, metalness: .04, transparent: true, opacity: .3,
          transmission: .72, thickness: .025, ior: 1.45, side: T.DoubleSide,
        });
        const addBox = (width: number, height: number, depth: number, x: number, y: number, z: number, material: Three.Material) => {
          if (width <= .005 || height <= .005 || depth <= .005) return;
          const mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), material);
          mesh.position.set(x, y, z);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData['studioWallId'] = wall.id;
          mesh.userData['studioId'] = wall.id;
          group.add(mesh);
        };
        for (const section of getStudioWallSections(wall, openings)) {
          addBox(section.end - section.start, section.top - section.bottom, wall.thickness,
            (section.start + section.end) / 2, (section.bottom + section.top) / 2, 0, wallMaterial);
        }
        for (const opening of openings.filter(item => item.wallId === wall.id)) {
          const left = Math.max(.05, Math.min(length - opening.width - .05, opening.position * length - opening.width / 2));
          const width = Math.min(opening.width, length - left - .05);
          const bottom = opening.type === 'door' ? 0 : opening.sillHeight;
          const top = Math.min(wall.height, bottom + opening.height);
          const frameDepth = wall.thickness + .045;
          const frameWidth = .055;
          addBox(frameWidth, top - bottom, frameDepth, left, (bottom + top) / 2, 0, trimMaterial);
          addBox(frameWidth, top - bottom, frameDepth, left + width, (bottom + top) / 2, 0, trimMaterial);
          addBox(width + frameWidth, frameWidth, frameDepth, left + width / 2, top - frameWidth / 2, 0, trimMaterial);
          if (opening.type === 'door') {
            const hinge = new T.Group();
            hinge.position.set(left + frameWidth, 0, wall.thickness * .52);
            hinge.rotation.y = -.22;
            const doorMaterial = new T.MeshStandardMaterial({ color: 0x795b40, roughness: .64 });
            const leaf = new T.Mesh(new T.BoxGeometry(Math.max(.1, width - frameWidth * 2), Math.max(.2, top - .06), .045), doorMaterial);
            leaf.position.set((width - frameWidth * 2) / 2, (top - .06) / 2, 0);
            leaf.castShadow = true;
            leaf.userData['studioId'] = wall.id;
            hinge.add(leaf);
            const handle = new T.Mesh(new T.SphereGeometry(.035, 12, 8), new T.MeshStandardMaterial({ color: 0xd4b477, metalness: .8, roughness: .25 }));
            handle.position.set(Math.max(.1, width - .17), .98, .04);
            hinge.add(handle);
            group.add(hinge);
          } else {
            addBox(width - .06, top - bottom - .06, .025, left + width / 2, (bottom + top) / 2, wall.thickness * .42, glassMaterial);
            addBox(width + frameWidth, frameWidth, frameDepth, left + width / 2, bottom + frameWidth / 2, 0, trimMaterial);
            addBox(width + frameWidth, frameWidth, frameDepth, left + width / 2, top - frameWidth / 2, 0, trimMaterial);
            addBox(.035, top - bottom - frameWidth * 2, frameDepth, left + width / 2, (bottom + top) / 2, 0, trimMaterial);
          }
        }
        group.traverse(node => { node.userData['studioId'] = wall.id; });
        group.visible = latest.current.showAllWalls || !['wall-south', 'wall-east'].includes(wall.id);
        return group;
      };
      function render() { if (!disposed) renderer.render(scene, camera); }
      latest.current.captureRef.current = () => {
        render();
        renderer.domElement.toBlob(blob => {
          if (!blob || disposed) return;
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          const fileName = (latest.current.layout.projectName ?? 'room-ai-studio')
            .normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
          anchor.href = url;
          anchor.download = (fileName || 'room-ai-studio') + '-3d.png';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1200);
        }, 'image/png');
      };
      latest.current.exportRenderPackRef.current = async () => {
        if (!room) throw new Error('3D scéna ještě není připravená. Počkej, až se místnost zobrazí.');
        const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
        const exportScene = new T.Scene();
        const exportedRoom = room.clone(true);
        exportedRoom.traverse(node => { if (node.userData['studioWallId']) node.visible = true; });
        const helpers: Three.Object3D[] = [];
        exportedRoom.traverse(node => {
          if (node.type === 'GridHelper' || node.type === 'BoxHelper') helpers.push(node);
        });
        helpers.forEach(helper => helper.removeFromParent());
        exportedRoom.updateMatrixWorld(true);
        exportScene.add(exportedRoom);
        const exporter = new GLTFExporter();
        const result = await exporter.parseAsync(exportScene, { binary: true, onlyVisible: true });
        if (!(result instanceof ArrayBuffer)) throw new Error('Three.js nevrátil platný binární GLB soubor.');
        return new Uint8Array(result);
      };
      function rebuild() {
        const version = ++rebuildVersion;
        if (room) { scene.remove(room); disposeTree(room); }
        if (selectionRef.current) { scene.remove(selectionRef.current); selectionRef.current.geometry.dispose(); selectionRef.current.material.dispose(); selectionRef.current = null; }
        objects.clear();
        wallObjects.clear();
        const layout = latest.current.layout;
        const dimensions = { width: layout.roomWidth ?? 6.4, depth: layout.roomDepth ?? 2.5 };
        const base = buildRoomScene(T, presetLayout(layout.env), 0xb6c8ba, dimensions, { studioMode: true });
        room = base.group as Three.Group;
        const floorMesh = room.children.find(child => child instanceof T.Mesh && child.geometry.type === 'PlaneGeometry') as Three.Mesh | undefined;
        if (floorMesh) {
          const oldMaterials = Array.isArray(floorMesh.material) ? floorMesh.material : [floorMesh.material];
          oldMaterials.forEach(material => material.dispose());
          const floorKind = layout.floorMaterial ?? 'oak';
          const floorTexture = floorTextures.get(floorKind);
          floorMesh.material = new T.MeshStandardMaterial({
            color: layout.floorColor ?? '#9b8064',
            map: floorTexture ?? null,
            bumpMap: floorTexture ?? null,
            bumpScale: floorKind === 'tile' ? .003 : floorKind === 'carpet' ? .012 : .006,
            roughness: floorKind === 'tile' ? .58 : floorKind === 'oak' ? .76 : .94,
            metalness: 0,
          });
          floorMesh.receiveShadow = true;
        }
        const oldFurniture = room.children.find(child => child instanceof T.Group);
        if (oldFurniture) { room.remove(oldFurniture); disposeTree(oldFurniture); }
        for (const wall of layout.walls ?? []) {
          const model = buildWallModel(wall, layout.openings ?? []);
          room.add(model);
          wallObjects.set(wall.id, model);
        }
        for (const object of layout.objects) {
          let model: Three.Object3D | undefined;
          if (object.kind === 'custom' && object.assetPath) {
            model = new T.Group();
            model.position.set(object.x, 0, object.z);
            model.rotation.y = object.rot;
            model.scale.set(object.width, object.height, object.depth);
            model.userData['studioId'] = object.id;
          } else if (object.kind === 'custom') {
            model = buildCustomStudioModel(T, object.parts ?? []) as Three.Group;
            model.position.set(object.x, 0, object.z);
            model.rotation.y = object.rot;
            model.scale.set(object.width, object.height, object.depth);
          } else {
            const temp = presetLayout(layout.env); temp.items[object.kind] = object;
            const built = buildRoomScene(T, temp, 0xb6c8ba, dimensions).group as Three.Group;
            const furniture = built.children.find(child => child instanceof T.Group);
            const index = (['desk','sofa','decor','lamp'] as FurnitureId[]).indexOf(object.kind);
            const presetModel = furniture?.children[index];
            if (presetModel) {
              presetModel.removeFromParent();
              presetModel.position.set(object.x, 0, object.z);
              presetModel.rotation.y = object.rot;
              presetModel.scale.set(object.width, object.height, object.depth);
              presetModel.traverse(child => {
                if (child instanceof T.Mesh && child.material instanceof T.MeshStandardMaterial && object.material !== 'standard') {
                  child.material.metalness = object.material === 'metal' ? .8 : 0;
                  child.material.roughness = object.material === 'wood' ? .85 : .2;
                  if (object.material === 'glass') { child.material.transparent = true; child.material.opacity = .5; }
                }
              });
              model = presetModel;
            }
            disposeTree(built);
          }
          if (model) {
            model.traverse(child => { child.userData['studioId'] = object.id; });
            room.add(model);
            objects.set(object.id, model);
            if (object.assetPath && latest.current.session) {
              const modelGroup = model;
              const authSession = latest.current.session;
              void (async () => {
                try {
                  const data = await loadPrivateStudioAsset(authSession, object.assetPath!);
                  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
                  const gltf = await new GLTFLoader().parseAsync(data, '');
                  if (disposed || version !== rebuildVersion || room === null) {
                    gltf.scene.traverse(node => {
                      const mesh = node as typeof node & { geometry?: { dispose?: () => void }; material?: { dispose?: () => void } | Array<{ dispose?: () => void }> };
                      mesh.geometry?.dispose?.();
                      if (Array.isArray(mesh.material)) mesh.material.forEach(material => material.dispose?.());
                      else mesh.material?.dispose?.();
                    });
                    return;
                  }
                  const bounds = new T.Box3().setFromObject(gltf.scene);
                  const size = bounds.getSize(new T.Vector3());
                  const maxDimension = Math.max(size.x, size.y, size.z);
                  if (!Number.isFinite(maxDimension) || maxDimension <= 0) throw new Error('Model má neplatné rozměry.');
                  const uniformScale = 1 / maxDimension;
                  const center = bounds.getCenter(new T.Vector3());
                  gltf.scene.scale.setScalar(uniformScale);
                  gltf.scene.position.set(-center.x * uniformScale, -bounds.min.y * uniformScale, -center.z * uniformScale);
                  gltf.scene.traverse(node => {
                    node.userData['studioId'] = object.id;
                    const mesh = node as typeof node & { isMesh?: boolean; castShadow?: boolean; receiveShadow?: boolean; material?: any };
                    if (!mesh.isMesh) return;
                    mesh.castShadow = true;
                    mesh.receiveShadow = true;
                    if (object.color && object.color !== '#ffffff' && mesh.material) {
                      const originalWasArray = Array.isArray(mesh.material);
                      const materials = originalWasArray ? mesh.material : [mesh.material];
                      const tinted = materials.map((material: any) => {
                        const clone = material.clone();
                        if (clone.color) clone.color.multiply(new T.Color(object.color));
                        return clone;
                      });
                      mesh.material = originalWasArray ? tinted : tinted[0];
                    }
                  });
                  modelGroup.add(gltf.scene);
                  selectionRef.current?.update();
                  render();
                } catch (error) {
                  if (!disposed && version === rebuildVersion) {
                    setError(error instanceof Error ? 'Model „' + (object.name ?? '3D model') + '“ se nepodařilo načíst: ' + error.message : '3D model se nepodařilo načíst.');
                  }
                }
              })();
            }
          }
        }
        scene.add(room);
        const gridSize = Math.max(dimensions.width, dimensions.depth) + 0.8;
        const grid = new T.GridHelper(gridSize, Math.round(gridSize * 5), 0x74857c, 0x434a49); grid.position.y = .009; room.add(grid);
        const selected = latest.current.selectedId ? objects.get(latest.current.selectedId) ?? wallObjects.get(latest.current.selectedId) : null;
        if (selected) { selectionRef.current = new T.BoxHelper(selected,0x74e5ba); scene.add(selectionRef.current); }
        render(); element.setAttribute('data-scene-ready','true');
      }
      const resize = () => { const { width, height } = element.getBoundingClientRect(); if (!width || !height) return; camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width,height); render(); };
      const observer = new ResizeObserver(resize); observer.observe(element);
      const raycaster = new T.Raycaster(); const pointer = new T.Vector2(); const plane = new T.Plane(new T.Vector3(0,1,0),0);
      let down = { x: 0, y: 0 }; let dragging: string | null = null; let offset = new T.Vector3();
      const ray = (event: PointerEvent) => { const r = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1); raycaster.setFromCamera(pointer,camera); };
      const hit = (event: PointerEvent) => { ray(event); return raycaster.intersectObjects([...objects.values(), ...wallObjects.values()],true)[0]?.object.userData['studioId'] as string | undefined; };
      const onDown = (event: PointerEvent) => {
        down = { x:event.clientX,y:event.clientY };
        if (event.button !== 0 || latest.current.mode !== 'move') return;
        const id = hit(event); const model = id ? objects.get(id) : null; if (!id || !model) return;
        dragging = id; controls.enabled = false; latest.current.onSelect(id); latest.current.onMoveStart?.();
        const point = raycaster.ray.intersectPlane(plane,new T.Vector3());
        if (point && model) offset = point.sub(model.position);
        renderer.domElement.setPointerCapture(event.pointerId);
      };
      const onMove = (event: PointerEvent) => { if (!dragging) return; ray(event); const point = raycaster.ray.intersectPlane(plane,new T.Vector3()); if (point) { let x = point.x-offset.x; let z = point.z-offset.z; if (latest.current.snapToGrid) { const step = latest.current.gridStep ?? .1; x = Math.round(x / step) * step; z = Math.round(z / step) * step; } latest.current.onMove(dragging,x,z); } };
      const onUp = (event: PointerEvent) => { const wasDragging = Boolean(dragging); if (!wasDragging && Math.hypot(event.clientX-down.x,event.clientY-down.y) < 5 && event.button === 0) latest.current.onSelect(hit(event) ?? null); if (wasDragging) latest.current.onMoveEnd?.(); dragging = null; controls.enabled = true; };
      controls.addEventListener('change',render);
      renderer.domElement.addEventListener('pointerdown',onDown,true); renderer.domElement.addEventListener('pointermove',onMove); renderer.domElement.addEventListener('pointerup',onUp); renderer.domElement.addEventListener('pointercancel',onUp);
      refresh.current = rebuild; reset.current = resetCamera;
      resize(); resetCamera(); rebuild();
      cleanup = () => { rebuildVersion += 1; latest.current.captureRef.current = null; latest.current.exportRenderPackRef.current = null; observer.disconnect(); controls.dispose(); if (room) disposeTree(room); if (selectionRef.current) { selectionRef.current.geometry.dispose(); selectionRef.current.material.dispose(); } wallTextures.forEach(texture => texture.dispose()); wallTextures.clear(); floorTextures.forEach(texture => texture.dispose()); floorTextures.clear(); renderer.dispose(); renderer.domElement.remove(); refresh.current = null; reset.current = null; };
    })().catch(e => { if (!disposed) setError(e instanceof Error ? e.message : '3D scénu nelze načíst.'); });
    return () => { disposed = true; cleanup(); };
  }, []);
  return <div className="studio-canvas" ref={host} aria-label="3D místnost">{error && <div role="alert" className="studio-canvas-error">3D scénu nelze zobrazit. {error}</div>}</div>;
}