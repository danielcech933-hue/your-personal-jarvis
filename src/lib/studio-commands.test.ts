import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { applyStudioAction, parseStudioCommand, applyStudioCommand } from './studio-commands';
import { createStudioObject, type StudioLayout } from './studio-layout';
import type { FurnitureId } from './room-layout';

const base = (): StudioLayout => ({
  env: 'apartment',
  objects: (['desk', 'sofa', 'decor', 'lamp'] as FurnitureId[]).map((kind, i) => createStudioObject(kind, i)),
});

function run(text: string) {
  const command = parseStudioCommand(text);
  if (!command) throw new Error('Command not recognized');
  const result = applyStudioCommand(base(), command, null);
  if (!result) throw new Error('Object not found');
  return result.layout;
}

describe('České příkazy studia', () => {
  test('přidá další sedačku', () => {
    assert.equal(run('Přidej do místnosti sedačku.').objects.filter(o => o.kind === 'sofa').length, 2);
  });
  test('posune stůl doleva o půl metru', () => {
    assert.equal(run('Posuň stůl doleva.').objects.find(o => o.kind === 'desk')?.x, -2.4);
  });
  test('otočí sedačku o 90 stupňů', () => {
    assert.equal(run('Otoč sedačku o 90 stupňů.').objects.find(o => o.kind === 'sofa')?.rot, Math.PI / 2);
  });
  test('změní lampu na bílou', () => {
    assert.equal(run('Změň barvu lampy na bílou.').objects.find(o => o.kind === 'lamp')?.color, '#ffffff');
  });
  test('přesune dekoraci ke stěně', () => {
    assert.equal(run('Přesuň dekoraci ke stěně.').objects.find(o => o.kind === 'decor')?.z, -1.3);
  });
  test('neznámý příkaz nic nezmění', () => {
    assert.equal(parseStudioCommand('Objednej pizzu'), null);
  });
});

describe('AI akce ve 3D studiu', () => {
  test('AI vytvoří nový objekt a vybere jej', () => {
    const result = applyStudioAction(base(), { operation: 'add', kind: 'sofa', color: '#ffffff' }, null);
    assert.ok(result);
    assert.equal(result.layout.objects.filter(o => o.kind === 'sofa').length, 2);
    assert.equal(result.layout.objects.find(o => o.id === result.selectedId)?.color, '#ffffff');
  });
  test('AI přesune vybraný objekt na konkrétní souřadnice', () => {
    const layout = base();
    const id = layout.objects.find(o => o.kind === 'sofa')!.id;
    const result = applyStudioAction(layout, { operation: 'move', objectId: id, x: -1.25, z: 0.4 }, null);
    assert.equal(result?.layout.objects.find(o => o.id === id)?.x, -1.25);
    assert.equal(result?.layout.objects.find(o => o.id === id)?.z, 0.4);
  });
  test('AI otočí objekt a upraví jeho velikost', () => {
    const layout = base();
    const id = layout.objects.find(o => o.kind === 'desk')!.id;
    const rotated = applyStudioAction(layout, { operation: 'rotate', objectId: id, rotationDegrees: 90 }, null);
    assert.equal(rotated?.layout.objects.find(o => o.id === id)?.rot, Math.PI / 2);
    const resized = applyStudioAction(rotated!.layout, { operation: 'resize', objectId: id, width: 1.5, height: 1.2 }, id);
    assert.equal(resized?.layout.objects.find(o => o.id === id)?.width, 1.5);
    assert.equal(resized?.layout.objects.find(o => o.id === id)?.height, 1.2);
  });
  test('AI změní materiál a barvu bez změny ostatních objektů', () => {
    const layout = base();
    const id = layout.objects.find(o => o.kind === 'sofa')!.id;
    const result = applyStudioAction(layout, { operation: 'style', objectId: id, color: '#ffffff', material: 'wood' }, null);
    assert.equal(result?.layout.objects.find(o => o.id === id)?.color, '#ffffff');
    assert.equal(result?.layout.objects.find(o => o.id === id)?.material, 'wood');
    assert.equal(result?.layout.objects.find(o => o.kind === 'desk')?.color, layout.objects.find(o => o.kind === 'desk')?.color);
  });
  test('AI zduplikuje a smaže konkrétní objekt', () => {
    const layout = base();
    const id = layout.objects.find(o => o.kind === 'lamp')!.id;
    const duplicate = applyStudioAction(layout, { operation: 'duplicate', objectId: id }, null);
    assert.equal(duplicate?.layout.objects.filter(o => o.kind === 'lamp').length, 2);
    const deletion = applyStudioAction(duplicate!.layout, { operation: 'delete', objectId: id }, duplicate!.selectedId);
    assert.equal(deletion?.layout.objects.some(o => o.id === id), false);
  });
  test('AI změní prostředí a odmítne neúplný příkaz', () => {
    const changed = applyStudioAction(base(), { operation: 'environment', env: 'rooftop' }, null);
    assert.equal(changed?.layout.env, 'rooftop');
    assert.equal(applyStudioAction(base(), { operation: 'rotate', kind: 'sofa' }, null), null);
  });
});
