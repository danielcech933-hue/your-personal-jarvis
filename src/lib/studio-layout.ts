import { loadRoomLayout, presetLayout, ROOM_BOUNDS, clampRoom, type FurnitureId, type RoomEnvironment } from './room-layout';

export type StudioKind = FurnitureId | 'custom';
export type StudioMaterial = 'standard' | 'wood' | 'metal' | 'glass';
export type StudioPart = {
  shape: 'box' | 'sphere' | 'cylinder';
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  color: string;
  material: StudioMaterial;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
};
export type StudioObject = {
  id: string;
  kind: StudioKind;
  name?: string;
  parts?: StudioPart[];
  x: number;
  z: number;
  rot: number;
  color: string;
  variant: string;
  width: number;
  height: number;
  depth: number;
  material: StudioMaterial;
};
export type StudioLayout = { env: RoomEnvironment; objects: StudioObject[] };
const KEY = 'jarvis.room.studio.v1';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function createStudioObject(kind: FurnitureId, index: number): StudioObject {
  return { ...presetLayout('apartment').items[kind], id: kind + '-' + index, kind, width: 1, height: 1, depth: 1, material: 'standard' };
}

export function initialStudio(): StudioLayout {
  const room = loadRoomLayout();
  return { env: room.env, objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => ({ ...createStudioObject(kind, i), ...room.items[kind] })) };
}

function isValidStudioPart(value: unknown): value is StudioPart {
  if (!isRecord(value)) return false;
  const allowedMaterials = ['standard', 'wood', 'metal', 'glass'];
  const numbers = [value.x, value.y, value.z, value.width, value.height, value.depth];
  const rotations = [value.rotationX ?? 0, value.rotationY ?? 0, value.rotationZ ?? 0];
  return ['box', 'sphere', 'cylinder'].includes(String(value.shape))
    && numbers.every(number => typeof number === 'number' && Number.isFinite(number))
    && rotations.every(number => typeof number === 'number' && Number.isFinite(number))
    && Number(value.x) >= -3 && Number(value.x) <= 3
    && Number(value.y) >= -0.5 && Number(value.y) <= 4
    && Number(value.z) >= -3 && Number(value.z) <= 3
    && [value.width, value.height, value.depth].every(number => Number(number) >= 0.03 && Number(number) <= 4)
    && rotations.every(number => Math.abs(Number(number)) <= 360)
    && isHexColor(value.color)
    && allowedMaterials.includes(String(value.material));
}

export function sanitizeStudioParts(parts: unknown): StudioPart[] | null {
  if (!Array.isArray(parts) || parts.length < 1 || parts.length > 50) return null;
  const validParts = parts.filter(isValidStudioPart);
  if (validParts.length !== parts.length) return null;
  return validParts.map(part => ({
    shape: part.shape,
    x: part.x,
    y: part.y,
    z: part.z,
    width: part.width,
    height: part.height,
    depth: part.depth,
    color: part.color,
    material: part.material,
    rotationX: part.rotationX ?? 0,
    rotationY: part.rotationY ?? 0,
    rotationZ: part.rotationZ ?? 0,
  }));
}

export function loadStudio(): StudioLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as unknown;
      if (isRecord(data) && ['cyber', 'park', 'apartment', 'rooftop'].includes(String(data.env)) && Array.isArray(data.objects)) {
        const objects = data.objects.filter(isRecord);
        const valid = objects.length === data.objects.length && objects.every(object => {
          const baseValid = typeof object.id === 'string'
            && ['desk', 'sofa', 'decor', 'lamp', 'custom'].includes(String(object.kind))
            && isHexColor(object.color)
            && [object.x, object.z, object.rot, object.width, object.height, object.depth].every(number => typeof number === 'number' && Number.isFinite(number))
            && Number(object.width) > 0 && Number(object.height) > 0 && Number(object.depth) > 0
            && ['standard', 'wood', 'metal', 'glass'].includes(String(object.material))
            && typeof object.variant === 'string';
          if (!baseValid) return false;
          if (object.kind === 'custom') return typeof object.name === 'string' && object.name.length > 0 && sanitizeStudioParts(object.parts) !== null;
          return true;
        });
        if (valid) return data as StudioLayout;
      }
    }
  } catch { /* fall back to the existing room */ }
  return initialStudio();
}

export function saveStudio(layout: StudioLayout): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(layout)); return true; } catch { return false; }
}

export function constrainObject(object: StudioObject): StudioObject {
  const next = {
    ...object,
    x: clampRoom(object.x, ROOM_BOUNDS.minX, ROOM_BOUNDS.maxX),
    z: clampRoom(object.z, ROOM_BOUNDS.minZ, ROOM_BOUNDS.maxZ),
    width: clampRoom(object.width, .2, 3),
    height: clampRoom(object.height, .2, 3),
    depth: clampRoom(object.depth, .2, 3),
  };
  if (next.kind === 'custom' && next.parts) next.parts = sanitizeStudioParts(next.parts) ?? [];
  return next;
}
