import { loadRoomLayout, presetLayout, clampRoom, type FurnitureId, type RoomEnvironment } from './room-layout';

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
  assetPath?: string;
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
export type StudioLayout = { env: RoomEnvironment; objects: StudioObject[]; projectName?: string; roomWidth?: number; roomDepth?: number };
export const DEFAULT_STUDIO_ROOM_WIDTH = 6.4;
export const DEFAULT_STUDIO_ROOM_DEPTH = 2.5;
const KEY = 'jarvis.room.studio.v1';
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isHexColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export function createStudioObject(kind: FurnitureId, index: number): StudioObject {
  return { ...presetLayout('apartment').items[kind], id: kind + '-' + index, kind, width: 1, height: 1, depth: 1, material: 'standard' };
}

export function initialStudio(): StudioLayout {
  const room = loadRoomLayout();
  return { env: room.env, projectName: 'Můj pokoj', roomWidth: DEFAULT_STUDIO_ROOM_WIDTH, roomDepth: DEFAULT_STUDIO_ROOM_DEPTH, objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => constrainObject({ ...createStudioObject(kind, i), ...room.items[kind] }, DEFAULT_STUDIO_ROOM_WIDTH, DEFAULT_STUDIO_ROOM_DEPTH)) };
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

export function parseStudioLayout(value: unknown, ownerId?: string): StudioLayout | null {
  if (!isRecord(value) || !['cyber', 'park', 'apartment', 'rooftop'].includes(String(value.env)) || !Array.isArray(value.objects) || value.objects.length > 80) return null;
  const roomWidth = value.roomWidth === undefined ? DEFAULT_STUDIO_ROOM_WIDTH : value.roomWidth;
  const roomDepth = value.roomDepth === undefined ? DEFAULT_STUDIO_ROOM_DEPTH : value.roomDepth;
  if (typeof roomWidth !== 'number' || !Number.isFinite(roomWidth) || roomWidth < 4 || roomWidth > 12) return null;
  if (typeof roomDepth !== 'number' || !Number.isFinite(roomDepth) || roomDepth < 2.5 || roomDepth > 8) return null;
  const ids = new Set<string>();
  const objects: StudioObject[] = [];
  for (const raw of value.objects) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 80 || ids.has(raw.id)) return null;
    const kind = raw.kind;
    if (!['desk', 'sofa', 'decor', 'lamp', 'custom'].includes(String(kind))) return null;
    const numbers = [raw.x, raw.z, raw.rot, raw.width, raw.height, raw.depth];
    if (!numbers.every(number => typeof number === 'number' && Number.isFinite(number))) return null;
    if (!isHexColor(raw.color) || !['standard', 'wood', 'metal', 'glass'].includes(String(raw.material)) || typeof raw.variant !== 'string') return null;
    if (Number(raw.x) < -12 || Number(raw.x) > 12 || Number(raw.z) < -8 || Number(raw.z) > 8) return null;
    if ([raw.width, raw.height, raw.depth].some(number => Number(number) < .2 || Number(number) > 3)) return null;
    let parts: StudioPart[] | undefined;
    let assetPath: string | undefined;
    let name: string | undefined;
    if (kind === 'custom') {
      if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 60) return null;
      if (raw.assetPath !== undefined) {
        if (typeof raw.assetPath !== 'string' || raw.assetPath.length > 160
          || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.glb$/i.test(raw.assetPath)
          || !ownerId || !raw.assetPath.startsWith(ownerId + '/')) return null;
        assetPath = raw.assetPath;
      }
      const parsedParts = raw.parts === undefined ? null : sanitizeStudioParts(raw.parts);
      if (raw.parts !== undefined && !parsedParts) return null;
      if (!parsedParts && !assetPath) return null;
      parts = parsedParts ?? undefined;
      name = raw.name.trim();
    }
    const object: StudioObject = {
      id: raw.id,
      kind: kind as StudioObject['kind'],
      ...(name ? { name } : {}),
      ...(parts ? { parts } : {}),
      ...(assetPath ? { assetPath } : {}),
      x: Number(raw.x), z: Number(raw.z), rot: Number(raw.rot),
      width: Number(raw.width), height: Number(raw.height), depth: Number(raw.depth),
      color: raw.color, variant: raw.variant, material: raw.material as StudioObject['material'],
    };
    ids.add(raw.id);
    objects.push(constrainObject(object, roomWidth, roomDepth));
  }
  const projectName = typeof value.projectName === 'string' && value.projectName.trim()
    ? value.projectName.trim().slice(0, 60)
    : 'Můj pokoj';
  return { env: value.env as RoomEnvironment, projectName, roomWidth, roomDepth, objects };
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

export function getStudioObjectFootprint(object: StudioObject) {
  if (object.kind === 'custom' && object.parts?.length) {
    const minX = Math.min(...object.parts.map(part => part.x - part.width / 2));
    const maxX = Math.max(...object.parts.map(part => part.x + part.width / 2));
    const minZ = Math.min(...object.parts.map(part => part.z - part.depth / 2));
    const maxZ = Math.max(...object.parts.map(part => part.z + part.depth / 2));
    return { width: Math.max(.1, maxX - minX) * object.width, depth: Math.max(.1, maxZ - minZ) * object.depth };
  }
  const baseWidth = object.kind === 'desk' ? 1.7 : object.kind === 'sofa' ? 1.8 : .85;
  const baseDepth = object.kind === 'desk' ? .72 : object.kind === 'sofa' ? .9 : .72;
  return { width: baseWidth * object.width, depth: baseDepth * object.depth };
}

export function constrainObject(
  object: StudioObject,
  roomWidth = DEFAULT_STUDIO_ROOM_WIDTH,
  roomDepth = DEFAULT_STUDIO_ROOM_DEPTH,
): StudioObject {
  let next: StudioObject = {
    ...object,
    width: clampRoom(object.width, .2, 3),
    height: clampRoom(object.height, .2, 3),
    depth: clampRoom(object.depth, .2, 3),
  };
  if (next.kind === 'custom' && next.parts) next.parts = sanitizeStudioParts(next.parts) ?? [];

  let footprint = getStudioObjectFootprint(next);
  const radians = next.rot;
  const boundsWidth = Math.abs(Math.cos(radians)) * footprint.width + Math.abs(Math.sin(radians)) * footprint.depth;
  const boundsDepth = Math.abs(Math.sin(radians)) * footprint.width + Math.abs(Math.cos(radians)) * footprint.depth;
  const fitScale = Math.min(1, (roomWidth - .1) / Math.max(boundsWidth, .1), (roomDepth - .1) / Math.max(boundsDepth, .1));
  if (fitScale < 1) {
    next = { ...next, width: Math.max(.2, next.width * fitScale), depth: Math.max(.2, next.depth * fitScale) };
    footprint = getStudioObjectFootprint(next);
  }
  const rotatedWidth = Math.abs(Math.cos(radians)) * footprint.width + Math.abs(Math.sin(radians)) * footprint.depth;
  const rotatedDepth = Math.abs(Math.sin(radians)) * footprint.width + Math.abs(Math.cos(radians)) * footprint.depth;
  next.x = clampRoom(next.x, -roomWidth / 2 + rotatedWidth / 2, roomWidth / 2 - rotatedWidth / 2);
  next.z = clampRoom(next.z, -roomDepth / 2 + rotatedDepth / 2, roomDepth / 2 - rotatedDepth / 2);
  return next;
}
