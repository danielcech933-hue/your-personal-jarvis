import { studioWallLength, type StudioPoint, type StudioWall, type StudioOpening } from './studio-architecture';

export const isPerimeterWall = (id: string) => ['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(id);
export const normalizeDegrees = (angle: number) => ((angle % 360) + 360) % 360;
export const radiansToDegrees = (angle: number) => normalizeDegrees(angle * 180 / Math.PI);
export const degreesToRadians = (angle: number) => normalizeDegrees(angle) * Math.PI / 180;
export const snapDegrees = (angle: number, step: number) => normalizeDegrees(step > 0 ? Math.round(angle / step) * step : angle);
export const wallCenter = (wall: StudioWall): StudioPoint => ({ x: (wall.start.x + wall.end.x) / 2, z: (wall.start.z + wall.end.z) / 2 });
export const wallAngle = (wall: StudioWall) => radiansToDegrees(Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x));
export function transformWall(wall: StudioWall, values: { length?: number; angle?: number; center?: StudioPoint }): StudioWall {
  if (isPerimeterWall(wall.id)) return wall;
  const center = values.center ?? wallCenter(wall);
  const half = (values.length ?? studioWallLength(wall)) / 2;
  const angle = degreesToRadians(values.angle ?? wallAngle(wall));
  const dx = Math.cos(angle) * half;
  const dz = Math.sin(angle) * half;
  return { ...wall, start: { x: center.x - dx, z: center.z - dz }, end: { x: center.x + dx, z: center.z + dz } };
}

/** Reject instead of clipping: the requested length, centre and angle must stay exact. Openings retain their wall-relative positions. */
export function validateWallEdit(previous: StudioWall, next: StudioWall, openings: StudioOpening[], width: number, depth: number): string | null {
  if (isPerimeterWall(previous.id) && (previous.start.x !== next.start.x || previous.start.z !== next.start.z || previous.end.x !== next.end.x || previous.end.z !== next.end.z)) return 'Obvodovou stěnu řídí rozměry místnosti.';
  const numbers = [next.start.x, next.start.z, next.end.x, next.end.z, next.height, next.thickness];
  if (!numbers.every(Number.isFinite)) return 'Zadej konečné číselné hodnoty.';
  const length = studioWallLength(next);
  if (length < .4 - 1e-9 || length > 20) return 'Délka stěny musí být alespoň 0,40 m a nejvýše 20 m.';
  if ([next.start, next.end].some(p => Math.abs(p.x) > width / 2 + 1e-9 || Math.abs(p.z) > depth / 2 + 1e-9)) return 'Stěna by přesahovala hranice místnosti. Uprav délku nebo střed.';
  if (next.height < 2 || next.height > 4 || next.thickness < .06 || next.thickness > .4 || !/^#[0-9a-f]{6}$/i.test(next.color) || !['plaster', 'brick', 'concrete', 'wood', 'glass'].includes(next.material)) return 'Neplatné rozměry nebo materiál stěny.';
  const hosted = openings.filter(o => o.wallId === next.id);
  if (hosted.some(o => o.position * length - o.width / 2 < .05 - 1e-9 || o.position * length + o.width / 2 > length - .05 + 1e-9 || o.width > length - .2 + 1e-9 || o.sillHeight + o.height > next.height + 1e-9)) return 'Změna by poškodila dveře nebo okno. Nejdřív uprav otvor.';
  if (hosted.some((o, i) => hosted.slice(i + 1).some(other => Math.abs(o.position - other.position) * length < (o.width + other.width) / 2 + .02 - 1e-9))) return 'Změna by způsobila překrytí dveří nebo oken.';
  return null;
}
export function snapPlanPoint(point: StudioPoint, step: number, width: number, depth: number): StudioPoint {
  const snap = (n: number) => step > 0 ? Math.round(n / step) * step : n;
  return { x: Math.max(-width / 2, Math.min(width / 2, snap(point.x))), z: Math.max(-depth / 2, Math.min(depth / 2, snap(point.z))) };
}
export function draftWallEnd(start: StudioPoint, end: StudioPoint, endpoints: StudioPoint[], step: number, width: number, depth: number, precise = false) {
  const nearest = endpoints.map(point => ({ point, distance: Math.hypot(point.x - end.x, point.z - end.z) })).sort((a,b) => a.distance - b.distance)[0];
  if (nearest && nearest.distance <= .16) return { point: nearest.point, snapped: 'Koncový bod' };
  const dx = end.x - start.x, dz = end.z - start.z;
  const angle = radiansToDegrees(Math.atan2(dz, dx));
  const target = snapDegrees(angle, precise ? 15 : 45);
  const difference = Math.min(normalizeDegrees(angle - target), normalizeDegrees(target - angle));
  if (precise || difference <= 4) {
    const length = Math.hypot(dx, dz);
    const rad = degreesToRadians(target);
    // Shorten along the ray at room boundaries without changing the snapped angle.
    const ux = Math.cos(rad), uz = Math.sin(rad);
    const maxX = Math.abs(ux) < 1e-9 ? Infinity : ((ux > 0 ? width / 2 : -width / 2) - start.x) / ux;
    const maxZ = Math.abs(uz) < 1e-9 ? Infinity : ((uz > 0 ? depth / 2 : -depth / 2) - start.z) / uz;
    const size = Math.max(0, Math.min(step > 0 ? Math.round(length / step) * step : length, maxX, maxZ));
    return { point: { x: start.x + ux * size, z: start.z + uz * size }, snapped: target + '°' };
  }
  return { point: snapPlanPoint(end, step, width, depth), snapped: '' };
}
export type CameraPreset = 'default' | 'front' | 'back' | 'left' | 'right' | 'top';
export function cameraPresetPosition(preset: CameraPreset, dimension: number): [number, number, number] {
  const distance = Math.max(6, dimension * 1.7);
  switch (preset) {
    case 'front': return [0, distance * .5, distance];
    case 'back': return [0, distance * .5, -distance];
    case 'left': return [-distance, distance * .5, 0];
    case 'right': return [distance, distance * .5, 0];
    case 'top': return [0, distance, .001];
    default: return [dimension * 1.1, Math.max(6, dimension * .85), dimension * 1.45];
  }
}
export function rotationKeyDelta(code: string, shift: boolean, alt: boolean): number | null {
  if (code !== 'KeyQ' && code !== 'KeyE') return null;
  return (code === 'KeyQ' ? -1 : 1) * (alt ? 90 : shift ? 45 : 15);
}
