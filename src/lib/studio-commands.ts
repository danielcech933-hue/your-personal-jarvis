import { createStudioObject, constrainObject, sanitizeStudioParts, type StudioLayout, type StudioObject, type StudioPart, type StudioKind, type StudioFloorMaterial } from './studio-layout';
import type { FurnitureId, RoomEnvironment } from './room-layout';
import { createStudioWall, resizeStudioPerimeterWalls, studioWallLength, type StudioOpening, type StudioWall, type StudioWallMaterial } from './studio-architecture';

export type StudioCommand =
  | { type: 'add'; kind: FurnitureId }
  | { type: 'patch'; kind: FurnitureId | null; patch: Partial<StudioObject>; relative?: boolean };

export type StudioAction = {
  operation: 'add' | 'create_custom' | 'update_custom' | 'move' | 'rotate' | 'resize' | 'style' | 'delete' | 'duplicate' | 'environment' | 'add_wall' | 'update_wall' | 'delete_wall' | 'add_opening' | 'update_opening' | 'delete_opening' | 'room_dimensions' | 'floor_style';
  objectId?: string;
  kind?: FurnitureId;
  name?: string;
  parts?: StudioPart[];
  x?: number;
  z?: number;
  rotationDegrees?: number;
  width?: number;
  height?: number;
  depth?: number;
  color?: string;
  variant?: string;
  material?: StudioObject['material'];
  env?: RoomEnvironment;
  startX?: number;
  startZ?: number;
  endX?: number;
  endZ?: number;
  wallHeight?: number;
  thickness?: number;
  wallColor?: string;
  wallMaterial?: StudioWallMaterial;
  openingType?: StudioOpening['type'];
  openingWidth?: number;
  openingHeight?: number;
  sillHeight?: number;
  position?: number;
  roomWidth?: number;
  roomDepth?: number;
  floorMaterial?: StudioFloorMaterial;
  floorColor?: string;
};

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fitObject = (layout: StudioLayout, object: StudioObject) => constrainObject(object, layout.roomWidth, layout.roomDepth);

export function parseStudioCommand(text: string): StudioCommand | null {
  const value = normalize(text);
  const kind: FurnitureId | null = /stul|stolu|stolem/.test(value) ? 'desk' : /sedack|sedacku|sedackou|sofa|gauc/.test(value) ? 'sofa' : /lamp|svetl/.test(value) ? 'lamp' : /dekor|rostlin/.test(value) ? 'decor' : null;
  if (/pridej/.test(value)) return kind ? { type: 'add', kind } : null;
  if (/barv/.test(value)) {
    const colors: Record<string, string> = { bil: '#ffffff', cern: '#202020', cerven: '#a83d47', zelen: '#386f59', modr: '#3c6eaa', sed: '#959ba3', zlat: '#b59a60' };
    const color = Object.entries(colors).find(([name]) => value.includes(name))?.[1] ?? text.match(/#[0-9a-f]{6}\b/i)?.[0];
    return color ? { type: 'patch', kind, patch: { color } } : null;
  }
  if (/otoc/.test(value)) {
    const degrees = value.match(/(-?\d+(?:[.,]\d+)?)\s*(?:stup|°)/)?.[1];
    return degrees ? { type: 'patch', kind, patch: { rot: Number(degrees.replace(',', '.')) * Math.PI / 180 }, relative: true } : null;
  }
  if (/posun|presun/.test(value)) {
    if (/sten/.test(value)) return { type: 'patch', kind, patch: { z: -1.3 } };
    const amount = Number(value.match(/(\d+(?:[.,]\d+)?)\s*m(?:etr|\b)/)?.[1]?.replace(',', '.') ?? .5);
    const patch = /doleva/.test(value) ? { x: -amount } : /doprava/.test(value) ? { x: amount } : /dopredu/.test(value) ? { z: amount } : /dozadu/.test(value) ? { z: -amount } : null;
    return patch ? { type: 'patch', kind, patch, relative: true } : null;
  }
  return null;
}

function nextObjectId(layout: StudioLayout, kind: StudioKind) {
  let index = 0;
  while (layout.objects.some(object => object.id === kind + '-' + index)) index += 1;
  return kind + '-' + index;
}

function findTarget(layout: StudioLayout, action: StudioAction, selectedId: string | null) {
  if (action.objectId) {
    const byId = layout.objects.find(object => object.id === action.objectId);
    if (byId) return byId;
  }
  if (selectedId) {
    const selected = layout.objects.find(object => object.id === selectedId);
    if (selected && (!action.kind || selected.kind === action.kind)) return selected;
  }
  return action.kind ? [...layout.objects].reverse().find(object => object.kind === action.kind) ?? null : null;
}

export function applyStudioAction(
  layout: StudioLayout,
  action: StudioAction,
  selectedId: string | null,
): { layout: StudioLayout; selectedId: string | null; message: string } | null {
  const walls = layout.walls ?? [];
  const openings = layout.openings ?? [];
  const roomWidth = layout.roomWidth ?? 6.4;
  const roomDepth = layout.roomDepth ?? 2.5;
  const wallBounds = (point: { x: number; z: number }) => ({
    x: Math.max(-roomWidth / 2, Math.min(roomWidth / 2, point.x)),
    z: Math.max(-roomDepth / 2, Math.min(roomDepth / 2, point.z)),
  });
  const cleanWallId = action.objectId;
  const selectedWall = (id?: string) => walls.find(wall => wall.id === id) ?? null;
  const selectedOpening = (id?: string) => openings.find(opening => opening.id === id) ?? null;

  if (action.operation === 'floor_style') {
    if (action.floorMaterial !== undefined && !['oak', 'tile', 'concrete', 'carpet'].includes(action.floorMaterial)) return null;
    if (action.floorColor !== undefined && !/^#[0-9a-f]{6}$/i.test(action.floorColor)) return null;
    if (action.floorMaterial === undefined && action.floorColor === undefined) return null;
    return {
      layout: {
        ...layout,
        ...(action.floorMaterial ? { floorMaterial: action.floorMaterial } : {}),
        ...(action.floorColor ? { floorColor: action.floorColor } : {}),
      },
      selectedId,
      message: 'Upravil jsem podlahu místnosti.',
    };
  }

  if (action.operation === 'room_dimensions') {
    const nextWidth = action.roomWidth ?? roomWidth;
    const nextDepth = action.roomDepth ?? roomDepth;
    if (!Number.isFinite(nextWidth) || !Number.isFinite(nextDepth)
      || nextWidth < 4 || nextWidth > 12 || nextDepth < 2.5 || nextDepth > 8) return null;
    const outOfBoundsPartition = walls.find(wall =>
      !['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(wall.id)
      && [wall.start, wall.end].some(point =>
        Math.abs(point.x) > nextWidth / 2 + .001 || Math.abs(point.z) > nextDepth / 2 + .001
      )
    );
    if (outOfBoundsPartition) return null;
    const next: StudioLayout = {
      ...layout,
      roomWidth: nextWidth,
      roomDepth: nextDepth,
      walls: resizeStudioPerimeterWalls(walls, nextWidth, nextDepth),
      objects: layout.objects.map(object => constrainObject(object, nextWidth, nextDepth)),
    };
    return { layout: next, selectedId, message: 'Rozměry místnosti byly změněny na ' + nextWidth.toFixed(1) + ' × ' + nextDepth.toFixed(1) + ' m.' };
  }

  if (action.operation === 'add_wall') {
    if ([action.startX, action.startZ, action.endX, action.endZ].some(value => value === undefined || !Number.isFinite(value))) return null;
    const start = wallBounds({ x: action.startX!, z: action.startZ! });
    const end = wallBounds({ x: action.endX!, z: action.endZ! });
    if (Math.hypot(end.x - start.x, end.z - start.z) < .4 || walls.length >= 100) return null;
    let index = 0;
    while (walls.some(wall => wall.id === 'wall-custom-' + index)) index += 1;
    const base = createStudioWall(start, end, index);
    const wall: StudioWall = {
      ...base,
      height: Math.max(2, Math.min(4, action.wallHeight ?? base.height)),
      thickness: Math.max(.06, Math.min(.4, action.thickness ?? base.thickness)),
      color: /^#[0-9a-f]{6}$/i.test(action.wallColor ?? '') ? action.wallColor! : base.color,
      material: action.wallMaterial ?? base.material,
    };
    return { layout: { ...layout, walls: [...walls, wall] }, selectedId: wall.id, message: 'Přidal jsem stěnu dlouhou ' + studioWallLength(wall).toFixed(2) + ' m.' };
  }

  if (action.operation === 'update_wall') {
    const target = selectedWall(cleanWallId ?? selectedId ?? undefined);
    if (!target) return null;
    if (['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(target.id)
      && [action.startX, action.startZ, action.endX, action.endZ].some(value => value !== undefined)) return null;
    const nextWall: StudioWall = {
      ...target,
      start: action.startX !== undefined || action.startZ !== undefined
        ? wallBounds({ x: action.startX ?? target.start.x, z: action.startZ ?? target.start.z }) : target.start,
      end: action.endX !== undefined || action.endZ !== undefined
        ? wallBounds({ x: action.endX ?? target.end.x, z: action.endZ ?? target.end.z }) : target.end,
      height: Math.max(2, Math.min(4, action.wallHeight ?? target.height)),
      thickness: Math.max(.06, Math.min(.4, action.thickness ?? target.thickness)),
      color: /^#[0-9a-f]{6}$/i.test(action.wallColor ?? '') ? action.wallColor! : target.color,
      material: action.wallMaterial ?? target.material,
    };
    const length = studioWallLength(nextWall);
    if (length < .4) return null;
    const nextOpenings = openings.map(opening => {
      if (opening.wallId !== target.id) return opening;
      const position = Math.max((opening.width / 2 + .1) / length, Math.min(1 - (opening.width / 2 + .1) / length, opening.position));
      const sillHeight = opening.type === 'door' ? 0 : Math.min(opening.sillHeight, nextWall.height - .4);
      return { ...opening, position, sillHeight, height: Math.min(opening.height, nextWall.height - sillHeight) };
    });
    const wallOpenings = nextOpenings.filter(opening => opening.wallId === target.id);
    if (wallOpenings.some(opening => length < opening.width + .2)
      || wallOpenings.some((opening, index) => wallOpenings.slice(index + 1).some(other =>
        Math.abs(other.position * length - opening.position * length) < (other.width + opening.width) / 2 + .02
      ))) return null;
    return {
      layout: { ...layout, walls: walls.map(wall => wall.id === target.id ? nextWall : wall), openings: nextOpenings },
      selectedId: target.id,
      message: 'Upravil jsem stěnu. Nová délka je ' + length.toFixed(2) + ' m.',
    };
  }

  if (action.operation === 'delete_wall') {
    const target = selectedWall(cleanWallId ?? selectedId ?? undefined);
    if (!target || ['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(target.id)) return null;
    return {
      layout: { ...layout, walls: walls.filter(wall => wall.id !== target.id), openings: openings.filter(opening => opening.wallId !== target.id) },
      selectedId: null,
      message: 'Odstranil jsem vnitřní stěnu a její otvory.',
    };
  }

  if (action.operation === 'add_opening') {
    if (!action.objectId || (action.openingType !== 'door' && action.openingType !== 'window')) return null;
    const wall = selectedWall(action.objectId);
    if (!wall || openings.length >= 100) return null;
    const length = studioWallLength(wall);
    const width = Math.max(.4, Math.min(2.4, action.openingWidth ?? (action.openingType === 'door' ? .9 : 1.2)));
    const sillHeight = action.openingType === 'door' ? 0 : Math.max(0, Math.min(wall.height - .4, action.sillHeight ?? .9));
    const height = Math.max(.4, Math.min(wall.height - sillHeight, action.openingHeight ?? (action.openingType === 'door' ? 2.1 : 1.15)));
    if (length < width + .2 || sillHeight + height > wall.height) return null;
    const position = Math.max((width / 2 + .1) / length, Math.min(1 - (width / 2 + .1) / length, action.position ?? .5));
    const collision = openings.some(opening => {
      if (opening.wallId !== wall.id) return false;
      return Math.abs(opening.position * length - position * length) < (opening.width + width) / 2 + .02;
    });
    if (collision) return null;
    const opening: StudioOpening = {
      id: 'opening-' + action.openingType + '-' + crypto.randomUUID(),
      wallId: wall.id,
      type: action.openingType,
      position,
      width,
      height,
      sillHeight,
    };
    return { layout: { ...layout, openings: [...openings, opening] }, selectedId: opening.id, message: action.openingType === 'door' ? 'Přidal jsem dveře do stěny.' : 'Přidal jsem okno do stěny.' };
  }

  if (action.operation === 'update_opening') {
    const target = selectedOpening(cleanWallId ?? selectedId ?? undefined);
    if (!target) return null;
    const wall = selectedWall(target.wallId);
    if (!wall) return null;
    const length = studioWallLength(wall);
    const type = action.openingType ?? target.type;
    const width = Math.max(.4, Math.min(Math.min(2.4, length - .2), action.openingWidth ?? target.width));
    const sillHeight = type === 'door' ? 0 : Math.max(0, Math.min(wall.height - .4, action.sillHeight ?? target.sillHeight));
    const height = Math.max(.4, Math.min(wall.height - sillHeight, action.openingHeight ?? target.height));
    const position = Math.max((width / 2 + .1) / length, Math.min(1 - (width / 2 + .1) / length, action.position ?? target.position));
    const collision = openings.some(opening => opening.id !== target.id && opening.wallId === wall.id
      && Math.abs(opening.position * length - position * length) < (opening.width + width) / 2 + .02);
    if (collision) return null;
    const updated = { ...target, type, width, height, sillHeight, position };
    return { layout: { ...layout, openings: openings.map(opening => opening.id === target.id ? updated : opening) }, selectedId: target.id, message: 'Upravil jsem rozměry a polohu otvoru.' };
  }

  if (action.operation === 'delete_opening') {
    const target = selectedOpening(cleanWallId ?? selectedId ?? undefined);
    if (!target) return null;
    return { layout: { ...layout, openings: openings.filter(opening => opening.id !== target.id) }, selectedId: null, message: 'Odstranil jsem dveře nebo okno.' };
  }

  if (action.operation === 'environment') {
    if (!action.env) return null;
    return { layout: { ...layout, env: action.env }, selectedId, message: 'Prostředí místnosti bylo změněno.' };
  }

  if (action.operation === 'create_custom') {
    const parts = sanitizeStudioParts(action.parts);
    const name = action.name?.trim().slice(0, 60);
    if (!parts || !name) return null;
    const id = nextObjectId(layout, 'custom');
    const customCount = layout.objects.filter(object => object.kind === 'custom').length;
    const object: StudioObject = fitObject(layout, {
      id,
      kind: 'custom',
      name,
      parts,
      x: action.x ?? Math.min(2.4, customCount * 0.7),
      z: action.z ?? 0,
      rot: (action.rotationDegrees ?? 0) * Math.PI / 180,
      color: parts[0]!.color,
      variant: 'custom',
      width: action.width ?? 1,
      height: action.height ?? 1,
      depth: action.depth ?? 1,
      material: 'standard',
    });
    return { layout: { ...layout, objects: [...layout.objects, object] }, selectedId: id, message: 'Vytvořil jsem 3D model „' + name + '“.' };
  }

  if (action.operation === 'update_custom') {
    const target = findTarget(layout, action, selectedId);
    const parts = sanitizeStudioParts(action.parts);
    if (!target || target.kind !== 'custom' || !parts) return null;
    const name = action.name?.trim().slice(0, 60) || target.name || 'Vlastní model';
    const updated = fitObject(layout, { ...target, name, parts, color: parts[0]!.color });
    return {
      layout: { ...layout, objects: layout.objects.map(object => object.id === target.id ? updated : object) },
      selectedId: target.id,
      message: 'Aktualizoval jsem 3D model „' + name + '“.',
    };
  }

  if (action.operation === 'add') {
    if (!action.kind) return null;
    const id = nextObjectId(layout, action.kind);
    const base = createStudioObject(action.kind, Number(id.split('-').at(-1) ?? 0));
    const object = fitObject(layout, {
      ...base,
      id,
      ...(action.x !== undefined ? { x: action.x } : {}),
      ...(action.z !== undefined ? { z: action.z } : {}),
      ...(action.width !== undefined ? { width: action.width } : {}),
      ...(action.height !== undefined ? { height: action.height } : {}),
      ...(action.depth !== undefined ? { depth: action.depth } : {}),
      ...(action.color ? { color: action.color } : {}),
      ...(action.variant ? { variant: action.variant } : {}),
      ...(action.material ? { material: action.material } : {}),
      ...(action.rotationDegrees !== undefined ? { rot: action.rotationDegrees * Math.PI / 180 } : {}),
    });
    const label = object.kind === 'sofa' ? 'sedačku' : object.kind === 'desk' ? 'stůl' : object.kind === 'lamp' ? 'lampu' : 'dekoraci';
    return { layout: { ...layout, objects: [...layout.objects, object] }, selectedId: id, message: 'Přidal jsem ' + label + '.' };
  }

  const target = findTarget(layout, action, selectedId);
  if (!target) return null;

  if (action.operation === 'delete') {
    const objects = layout.objects.filter(object => object.id !== target.id);
    return { layout: { ...layout, objects }, selectedId: objects[0]?.id ?? null, message: 'Objekt byl odstraněn.' };
  }

  if (action.operation === 'duplicate') {
    const id = nextObjectId(layout, target.kind);
    const copy = fitObject(layout, { ...target, id, x: target.x + 0.5, ...(target.parts ? { parts: target.parts.map(part => ({ ...part })) } : {}) });
    return { layout: { ...layout, objects: [...layout.objects, copy] }, selectedId: copy.id, message: 'Objekt byl zkopírován.' };
  }

  let patch: Partial<StudioObject> = {};
  if (action.operation === 'move') {
    patch = {
      ...(action.x !== undefined ? { x: action.x } : {}),
      ...(action.z !== undefined ? { z: action.z } : {}),
    };
  } else if (action.operation === 'rotate') {
    if (action.rotationDegrees === undefined) return null;
    patch = { rot: action.rotationDegrees * Math.PI / 180 };
  } else if (action.operation === 'resize') {
    patch = {
      ...(action.width !== undefined ? { width: action.width } : {}),
      ...(action.height !== undefined ? { height: action.height } : {}),
      ...(action.depth !== undefined ? { depth: action.depth } : {}),
    };
  } else if (action.operation === 'style') {
    patch = {
      ...(action.color ? { color: action.color } : {}),
      ...(action.variant ? { variant: action.variant } : {}),
      ...(action.material ? { material: action.material } : {}),
      ...(target.kind === 'custom' && target.parts ? {
        parts: target.parts.map(part => ({
          ...part,
          ...(action.color ? { color: action.color } : {}),
          ...(action.material ? { material: action.material } : {}),
        })),
      } : {}),
    };
  }
  if (!Object.keys(patch).length) return null;

  const updated = fitObject(layout, { ...target, ...patch });
  return {
    layout: { ...layout, objects: layout.objects.map(object => object.id === target.id ? updated : object) },
    selectedId: target.id,
    message: 'Úprava byla provedena.',
  };
}

export function applyStudioCommand(
  layout: StudioLayout,
  command: StudioCommand,
  selectedId: string | null,
): { layout: StudioLayout; selectedId: string; message: string } | null {
  if (command.type === 'add') {
    const id = nextObjectId(layout, command.kind);
    const index = Number(id.split('-').at(-1) ?? 0);
    const object = createStudioObject(command.kind, index);
    object.x = Math.min((layout.roomWidth ?? 6.4) / 2 - .5, object.x + layout.objects.filter(o => o.kind === command.kind).length * .35);
    const fitted = fitObject(layout, object);
    return { layout: { ...layout, objects: [...layout.objects, fitted] }, selectedId: fitted.id, message: 'Objekt přidán.' };
  }
  const selected = layout.objects.find(o => o.id === selectedId && (!command.kind || o.kind === command.kind)) ?? (command.kind ? layout.objects.find(o => o.kind === command.kind) : undefined);
  if (!selected) return null;
  const patch = { ...command.patch };
  if (command.relative) for (const key of ['x', 'z', 'rot'] as const) {
    const change = patch[key];
    if (change !== undefined) patch[key] = selected[key] + change;
  }
  return { layout: { ...layout, objects: layout.objects.map(o => o.id === selected.id ? fitObject(layout, { ...o, ...patch }) : o) }, selectedId: selected.id, message: 'Změna provedena.' };
}
