import { createStudioObject, constrainObject, type StudioLayout, type StudioObject } from './studio-layout';
import type { FurnitureId } from './room-layout';

export type StudioCommand = { type: 'add'; kind: FurnitureId } | { type: 'patch'; kind: FurnitureId | null; patch: Partial<StudioObject>; relative?: boolean };
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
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
export function applyStudioCommand(layout: StudioLayout, command: StudioCommand, selectedId: string | null): { layout: StudioLayout; selectedId: string; message: string } | null {
  if (command.type === 'add') {
    let index = layout.objects.length;
    while (layout.objects.some(o => o.id === `${command.kind}-${index}`)) index++;
    const object = createStudioObject(command.kind, index);
    object.x = Math.min(3.2, object.x + layout.objects.filter(o => o.kind === command.kind).length * .35);
    return { layout: { ...layout, objects: [...layout.objects, object] }, selectedId: object.id, message: 'Objekt přidán.' };
  }
  const selected = layout.objects.find(o => o.id === selectedId && (!command.kind || o.kind === command.kind)) ?? layout.objects.find(o => o.kind === command.kind);
  if (!selected) return null;
  const patch = { ...command.patch };
  if (command.relative) for (const key of ['x', 'z', 'rot'] as const) { const change = patch[key]; if (change !== undefined) patch[key] = selected[key] + change; }
  return { layout: { ...layout, objects: layout.objects.map(o => o.id === selected.id ? constrainObject({ ...o, ...patch }) : o) }, selectedId: selected.id, message: 'Změna provedena.' };
}