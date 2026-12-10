import { loadRoomLayout, presetLayout, ROOM_BOUNDS, clampRoom, type FurnitureId, type RoomEnvironment } from './room-layout';

export type StudioObject = { id: string; kind: FurnitureId; x: number; z: number; rot: number; color: string; variant: string; width: number; height: number; depth: number; material: 'standard' | 'wood' | 'metal' | 'glass' };
export type StudioLayout = { env: RoomEnvironment; objects: StudioObject[] };
const KEY = 'jarvis.room.studio.v1';
export function createStudioObject(kind: FurnitureId, index: number): StudioObject {
  return { ...presetLayout('apartment').items[kind], id: `${kind}-${index}`, kind, width: 1, height: 1, depth: 1, material: 'standard' };
}
export function initialStudio(): StudioLayout {
  const room = loadRoomLayout();
  return { env: room.env, objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => ({ ...createStudioObject(kind, i), ...room.items[kind] })) };
}
export function loadStudio(): StudioLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as StudioLayout;
      if (['cyber', 'park', 'apartment', 'rooftop'].includes(data.env) && Array.isArray(data.objects) && data.objects.every(o => ['desk', 'sofa', 'decor', 'lamp'].includes(o.kind) && typeof o.id === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) && [o.x,o.z,o.rot,o.width,o.height,o.depth].every(Number.isFinite) && o.width > 0 && o.height > 0 && o.depth > 0)) return data;
    }
  } catch { /* fall back to the existing room */ }
  return initialStudio();
}
export function saveStudio(layout: StudioLayout): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(layout)); return true; } catch { return false; }
}
export function constrainObject(object: StudioObject): StudioObject {
  return { ...object, x: clampRoom(object.x, ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX), z: clampRoom(object.z, ROOM_BOUNDS.minZ, ROOM_BOUNDS.maxZ), width: clampRoom(object.width, .2, 3), height: clampRoom(object.height, .2, 3), depth: clampRoom(object.depth, .2, 3) };
}