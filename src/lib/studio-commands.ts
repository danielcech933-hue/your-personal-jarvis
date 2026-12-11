import { createStudioObject, constrainObject, sanitizeStudioParts, type StudioLayout, type StudioObject, type StudioPart, type StudioKind } from './studio-layout';
import type { FurnitureId, RoomEnvironment } from './room-layout';

export type StudioCommand =
  | { type: 'add'; kind: FurnitureId }
  | { type: 'patch'; kind: FurnitureId | null; patch: Partial<StudioObject>; relative?: boolean };

export type StudioAction = {
  operation: 'add' | 'create_custom' | 'update_custom' | 'move' | 'rotate' | 'resize' | 'style' | 'delete' | 'duplicate' | 'environment';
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
