import { loadRoomLayout, presetLayout, clampRoom, type FurnitureId, type RoomEnvironment } from './room-layout';
import { createDefaultRoomOpenings, createRoomPerimeterWalls, studioWallLength, type StudioOpening, type StudioWall } from './studio-architecture';

export type StudioKind = FurnitureId | 'custom';
export type StudioMaterial = 'standard' | 'wood' | 'metal' | 'glass';
export type StudioFloorMaterial = 'oak' | 'tile' | 'concrete' | 'carpet';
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
export type StudioLayout = { env: RoomEnvironment; objects: StudioObject[]; walls: StudioWall[]; openings: StudioOpening[]; projectName?: string; roomWidth?: number; roomDepth?: number; floorMaterial?: StudioFloorMaterial; floorColor?: string };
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
  return { env: room.env, projectName: 'Můj pokoj', roomWidth: DEFAULT_STUDIO_ROOM_WIDTH, roomDepth: DEFAULT_STUDIO_ROOM_DEPTH, floorMaterial: 'oak', floorColor: '#9b8064', walls: createRoomPerimeterWalls(DEFAULT_STUDIO_ROOM_WIDTH, DEFAULT_STUDIO_ROOM_DEPTH), openings: createDefaultRoomOpenings(), objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => constrainObject({ ...createStudioObject(kind, i), ...room.items[kind] }, DEFAULT_STUDIO_ROOM_WIDTH, DEFAULT_STUDIO_ROOM_DEPTH)) };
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
  const floorMaterial = value.floorMaterial === undefined ? 'oak' : value.floorMaterial;
  const floorColor = value.floorColor === undefined ? '#9b8064' : value.floorColor;
  if (!['oak', 'tile', 'concrete', 'carpet'].includes(String(floorMaterial)) || !isHexColor(floorColor)) return null;
  const elementIds = new Set<string>();
  const wallsValue = value.walls;
  let walls: StudioWall[];
  if (wallsValue === undefined) {
    walls = createRoomPerimeterWalls(roomWidth, roomDepth);
    for (const wall of walls) elementIds.add(wall.id);
  } else {
    if (!Array.isArray(wallsValue) || wallsValue.length < 1 || wallsValue.length > 100) return null;
    const wallIds = new Set<string>();
    walls = [];
    for (const raw of wallsValue) {
      if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 80 || wallIds.has(raw.id) || elementIds.has(raw.id)) return null;
      if (!isRecord(raw.start) || !isRecord(raw.end)) return null;
      const coords = [raw.start.x, raw.start.z, raw.end.x, raw.end.z, raw.height, raw.thickness];
      if (!coords.every(number => typeof number === 'number' && Number.isFinite(number))) return null;
      const wall = {
        id: raw.id,
        start: { x: Number(raw.start.x), z: Number(raw.start.z) },
        end: { x: Number(raw.end.x), z: Number(raw.end.z) },
        height: Number(raw.height),
        thickness: Number(raw.thickness),
        color: raw.color,
        material: raw.material,
      } as StudioWall;
      const inside = (point: { x: number; z: number }) =>
        point.x >= -roomWidth / 2 - 0.01 && point.x <= roomWidth / 2 + 0.01
        && point.z >= -roomDepth / 2 - 0.01 && point.z <= roomDepth / 2 + 0.01;
      if (!inside(wall.start) || !inside(wall.end)
        || studioWallLength(wall) < 0.4 || studioWallLength(wall) > 20
        || wall.height < 2 || wall.height > 4
        || wall.thickness < 0.06 || wall.thickness > 0.4
        || !isHexColor(raw.color)
        || !['plaster', 'brick', 'concrete', 'wood', 'glass'].includes(String(raw.material))) return null;
      wallIds.add(raw.id);
      elementIds.add(raw.id);
      walls.push(wall);
    }
  }

  const openingsValue = value.openings;
  const openings: StudioOpening[] = [];
  if (openingsValue === undefined && value.walls === undefined) {
    openings.push(...createDefaultRoomOpenings());
    for (const opening of openings) {
      if (elementIds.has(opening.id)) return null;
      elementIds.add(opening.id);
    }
  } else if (openingsValue !== undefined) {
    if (!Array.isArray(openingsValue) || openingsValue.length > 100) return null;
    const openingIds = new Set<string>();
    for (const raw of openingsValue) {
      if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 100 || openingIds.has(raw.id) || elementIds.has(raw.id)) return null;
      if (typeof raw.wallId !== 'string' || !walls.some(wall => wall.id === raw.wallId)) return null;
      if (raw.type !== 'door' && raw.type !== 'window') return null;
      const numbers = [raw.position, raw.width, raw.height, raw.sillHeight];
      if (!numbers.every(number => typeof number === 'number' && Number.isFinite(number))) return null;
      const wall = walls.find(item => item.id === raw.wallId)!;
      const wallLength = studioWallLength(wall);
      const openingCenter = Number(raw.position) * wallLength;
      if (Number(raw.position) < 0.05 || Number(raw.position) > 0.95
        || Number(raw.width) < 0.4 || Number(raw.width) > 2.4
        || Number(raw.width) > wallLength - 0.2
        || openingCenter - Number(raw.width) / 2 < 0.05
        || openingCenter + Number(raw.width) / 2 > wallLength - 0.05
        || Number(raw.height) < 0.4 || Number(raw.height) > wall.height
        || Number(raw.sillHeight) < 0 || Number(raw.sillHeight) > wall.height - 0.4
        || Number(raw.sillHeight) + Number(raw.height) > wall.height + 0.001
        || (raw.type === 'door' && Number(raw.sillHeight) !== 0)) return null;
      const opening = {
        id: raw.id,
        wallId: raw.wallId,
        type: raw.type,
        position: Number(raw.position),
        width: Number(raw.width),
        height: Number(raw.height),
        sillHeight: Number(raw.sillHeight),
      } as StudioOpening;
      const overlaps = openings.some(existing => {
        if (existing.wallId !== opening.wallId) return false;
        const length = studioWallLength(wall);
        return Math.abs(existing.position * length - opening.position * length) < (existing.width + opening.width) / 2 - 0.01;
      });
      if (overlaps) return null;
      openingIds.add(raw.id);
      elementIds.add(raw.id);
      openings.push(opening);
    }
  }

  const ids = new Set<string>();
  const objects: StudioObject[] = [];
  for (const raw of value.objects) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.length < 1 || raw.id.length > 80 || ids.has(raw.id) || elementIds.has(raw.id)) return null;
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
    elementIds.add(raw.id);
    objects.push(constrainObject(object, roomWidth, roomDepth));
  }
  const projectName = typeof value.projectName === 'string' && value.projectName.trim()
    ? value.projectName.trim().slice(0, 60)
    : 'Můj pokoj';
  return { env: value.env as RoomEnvironment, projectName, roomWidth, roomDepth, floorMaterial: floorMaterial as StudioFloorMaterial, floorColor, walls, openings, objects };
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
