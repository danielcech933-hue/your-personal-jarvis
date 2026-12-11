export type StudioWallMaterial = 'plaster' | 'brick' | 'concrete' | 'wood' | 'glass';

export type StudioPoint = { x: number; z: number };

export type StudioWall = {
  id: string;
  start: StudioPoint;
  end: StudioPoint;
  height: number;
  thickness: number;
  color: string;
  material: StudioWallMaterial;
};

export type StudioOpening = {
  id: string;
  wallId: string;
  type: 'door' | 'window';
  /** Center of the opening along the wall, normalized to the wall's length (0..1). */
  position: number;
  width: number;
  height: number;
  /** Height of the bottom edge above the finished floor. Doors normally use 0. */
  sillHeight: number;
};

export type StudioWallSection = {
  start: number;
  end: number;
  bottom: number;
  top: number;
};

export const DEFAULT_WALL_HEIGHT = 2.7;
export const DEFAULT_WALL_THICKNESS = 0.15;
export const DEFAULT_WALL_COLOR = '#e5e0d7';

export function studioWallLength(wall: StudioWall) {
  return Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
}

export function createRoomPerimeterWalls(roomWidth: number, roomDepth: number): StudioWall[] {
  const x = roomWidth / 2;
  const z = roomDepth / 2;
  const common = {
    height: DEFAULT_WALL_HEIGHT,
    thickness: DEFAULT_WALL_THICKNESS,
    color: DEFAULT_WALL_COLOR,
    material: 'plaster' as const,
  };
  return [
    { ...common, id: 'wall-north', start: { x: -x, z: -z }, end: { x, z: -z } },
    { ...common, id: 'wall-east', start: { x, z: -z }, end: { x, z } },
    { ...common, id: 'wall-south', start: { x, z }, end: { x: -x, z } },
    { ...common, id: 'wall-west', start: { x: -x, z }, end: { x: -x, z: -z } },
  ];
}

export function createDefaultRoomOpenings(): StudioOpening[] {
  return [
    { id: 'opening-window-north', wallId: 'wall-north', type: 'window', position: 0.66, width: 1.35, height: 1.15, sillHeight: 0.88 },
    { id: 'opening-door-south', wallId: 'wall-south', type: 'door', position: 0.5, width: 0.9, height: 2.1, sillHeight: 0 },
  ];
}

export function getStudioWallSections(wall: StudioWall, openings: StudioOpening[]): StudioWallSection[] {
  const length = studioWallLength(wall);
  if (!Number.isFinite(length) || length < 0.01) return [];
  const relevant = openings
    .filter(opening => opening.wallId === wall.id)
    .map(opening => {
      const width = Math.min(Math.max(0.3, opening.width), Math.max(0.3, length - 0.1));
      const center = opening.position * length;
      const start = Math.max(0.05, Math.min(length - width - 0.05, center - width / 2));
      const end = start + width;
      const sill = opening.type === 'door' ? 0 : Math.max(0, Math.min(wall.height - 0.2, opening.sillHeight));
      const top = Math.max(sill + 0.2, Math.min(wall.height, sill + opening.height));
      return { start, end, sill, top };
    })
    .sort((a, b) => a.start - b.start);

  const sections: StudioWallSection[] = [];
  let cursor = 0;
  for (const opening of relevant) {
    const start = Math.max(cursor, opening.start);
    const end = Math.max(start, opening.end);
    if (start - cursor > 0.01) sections.push({ start: cursor, end: start, bottom: 0, top: wall.height });
    if (opening.sill > 0.01 && end - start > 0.01) {
      sections.push({ start, end, bottom: 0, top: opening.sill });
    }
    if (wall.height - opening.top > 0.01 && end - start > 0.01) {
      sections.push({ start, end, bottom: opening.top, top: wall.height });
    }
    cursor = Math.max(cursor, end);
  }
  if (length - cursor > 0.01) sections.push({ start: cursor, end: length, bottom: 0, top: wall.height });
  return sections;
}

export function getStudioWallPlanSegments(wall: StudioWall, openings: StudioOpening[]) {
  const length = studioWallLength(wall);
  const gaps = openings
    .filter(opening => opening.wallId === wall.id)
    .map(opening => {
      const start = Math.max(0, opening.position * length - opening.width / 2);
      const end = Math.min(length, opening.position * length + opening.width / 2);
      return { start, end };
    })
    .sort((a, b) => a.start - b.start);
  const segments: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const gap of gaps) {
    if (gap.start > cursor) segments.push({ start: cursor, end: gap.start });
    cursor = Math.max(cursor, gap.end);
  }
  if (cursor < length) segments.push({ start: cursor, end: length });
  return segments;
}

export function createStudioWall(start: StudioPoint, end: StudioPoint, index: number): StudioWall {
  return {
    id: 'wall-custom-' + index,
    start,
    end,
    height: DEFAULT_WALL_HEIGHT,
    thickness: DEFAULT_WALL_THICKNESS,
    color: DEFAULT_WALL_COLOR,
    material: 'plaster',
  };
}

export function addStudioOpeningAtPoint(
  walls: StudioWall[],
  openings: StudioOpening[],
  point: StudioPoint,
  type: StudioOpening['type'],
): { opening: StudioOpening | null; reason?: string } {
  let nearest: { wall: StudioWall; distance: number; position: number; length: number } | null = null;
  for (const wall of walls) {
    const dx = wall.end.x - wall.start.x;
    const dz = wall.end.z - wall.start.z;
    const lengthSq = dx * dx + dz * dz;
    const length = Math.sqrt(lengthSq);
    if (length < 0.4) continue;
    const position = Math.max(0, Math.min(1, ((point.x - wall.start.x) * dx + (point.z - wall.start.z) * dz) / lengthSq));
    const projectedX = wall.start.x + dx * position;
    const projectedZ = wall.start.z + dz * position;
    const distance = Math.hypot(point.x - projectedX, point.z - projectedZ);
    if (!nearest || distance < nearest.distance) nearest = { wall, distance, position, length };
  }
  if (!nearest || nearest.distance > 0.38) {
    return { opening: null, reason: 'Klikni blíže ke stěně, do které chceš vložit otvor.' };
  }
  const width = type === 'door' ? 0.9 : 1.2;
  const height = type === 'door' ? 2.1 : 1.15;
  const sillHeight = type === 'door' ? 0 : 0.9;
  if (nearest.length < width + 0.3) {
    return { opening: null, reason: 'Tato stěna je pro otvor příliš krátká.' };
  }
  const marginRatio = (width / 2 + 0.1) / nearest.length;
  const position = Math.max(marginRatio, Math.min(1 - marginRatio, nearest.position));
  const center = position * nearest.length;
  const overlap = openings.some(opening => {
    if (opening.wallId !== nearest!.wall.id) return false;
    const existingCenter = opening.position * nearest!.length;
    return Math.abs(existingCenter - center) < (opening.width + width) / 2 + 0.12;
  });
  if (overlap) return { opening: null, reason: 'Tento otvor se překrývá s jinými dveřmi nebo oknem.' };
  if (sillHeight + height > nearest.wall.height - 0.05) {
    return { opening: null, reason: 'Stěna je pro tento otvor příliš nízká.' };
  }
  const opening: StudioOpening = {
    id: 'opening-' + type + '-' + crypto.randomUUID(),
    wallId: nearest.wall.id,
    type,
    position,
    width,
    height,
    sillHeight,
  };
  return { opening };
}

export function resizeStudioPerimeterWalls(walls: StudioWall[], roomWidth: number, roomDepth: number) {
  const perimeter = new Map(createRoomPerimeterWalls(roomWidth, roomDepth).map(wall => [wall.id, wall]));
  return walls.map(wall => {
    const replacement = perimeter.get(wall.id);
    return replacement ? { ...wall, start: replacement.start, end: replacement.end } : wall;
  });
}
