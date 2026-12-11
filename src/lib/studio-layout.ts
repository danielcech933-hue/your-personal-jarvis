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
export type StudioLayout = { env: RoomEnvironment; objects: StudioObject[]; projectName?: string };
const KEY = 'jarvis.room.studio.v1';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function createStudioObject(kind: FurnitureId, index: number): StudioObject {
  return { ...presetLayout('apartment').items[kind], id: kind + '-' + index, kind, width: 1, height: 1, depth: 1, material: 'standard' };
}

export function initialStudio(): StudioLayout {
  const room = loadRoomLayout();
  return { env: room.env, projectName: 'Můj pokoj', objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => ({ ...createStudioObject(kind, i), ...room.items[kind] })) };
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

export function parseStudioLayout(value: unknown): StudioLayout | null {
  if (!isRecord(value) || !['cyber', 'park', 'apartment', 'rooftop'].includes(String(value.env)) || !Array.isArray(value.objects) || value.objects.length > 80) return null;
  const ids = new Set<string>();
  const objects: StudioObject[] = [];
  for (const raw of value.objects) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 80 || ids.has(raw.id)) return null;
    const kind = raw.kind;
    if (!['desk', 'sofa', 'decor', 'lamp', 'custom'].includes(String(kind))) return null;
    const numbers = [raw.x, raw.z, raw.rot, raw.width, raw.height, raw.depth];
    if (!numbers.every(number => typeof number === 'number' && Number.isFinite(number))) return null;
    if (!isHexColor(raw.color) || !['standard', 'wood', 'metal', 'glass'].includes(String(raw.material)) || typeof raw.variant !== 'string') return null;
    if (Number(raw.x) < -3.2 || Number(raw.x) > 3.2 || Number(raw.z) < -1.3 || Number(raw.z) > 1.2) return null;
    if ([raw.width, raw.height, raw.depth].some(number => Number(number) < .2 || Number(number) > 3)) return null;
    let parts: StudioPart[] | undefined;
    let name: string | undefined;
    if (kind === 'custom') {
      if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60) return null;
      const parsedParts = sanitizeStudioParts(raw.parts);
      if (!parsedParts) return null;
      parts = parsedParts;
      name = raw.name.trim();
    }
    const object: StudioObject = {
      id: raw.id,
      kind: kind as StudioObject['kind'],
      ...(name ? { name } : {}),
      ...(parts ? { parts } : {}),
      x: Number(raw.x), z: Number(raw.z), rot: Number(raw.rot),
      width: Number(raw.width), height: Number(raw.height), depth: Number(raw.depth),
      color: raw.color, variant: raw.variant, material: raw.material as StudioObject['material'],
    };
    ids.add(raw.id);
    objects.push(constrainObject(object));
  }
  const projectName = typeof value.projectName === 'string' && value.projectName.trim()
    ? value.projectName.trim().slice(0, 60)
    : 'Můj pokoj';
  return { env: value.env as RoomEnvironment, projectName, objects };
}

export function loadStudio(): StudioLayout {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = parseStudioLayout(JSON.parse(raw) as unknown);
      if (parsed) return parsed;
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
