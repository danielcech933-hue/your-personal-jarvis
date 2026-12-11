import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { applyStudioAction, parseStudioCommand, applyStudioCommand } from './studio-commands';
import { createStudioObject, getStudioObjectFootprint, parseStudioLayout, type StudioLayout, type StudioPart } from './studio-layout';
import { STUDIO_CATALOG, createCatalogObject } from './studio-catalog';
import { buildStudioInventoryCsv, buildStudioPlanSvg } from './studio-export';
import { decodeStudioZip, encodeStudioZip, studioZipCrc32 } from './studio-archive';
import type { FurnitureId } from './room-layout';
import { createDefaultRoomOpenings, createRoomPerimeterWalls, studioWallLength as studioWallLengthForTest } from './studio-architecture';
import { createStudioTemplate, STUDIO_TEMPLATES } from './studio-templates';

const base = (): StudioLayout => ({
  env: 'apartment',
  roomWidth: 6.4,
  roomDepth: 2.5,
  walls: createRoomPerimeterWalls(6.4, 2.5),
  openings: createDefaultRoomOpenings(),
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
    assert.equal(run('Posuň stůl doleva.').objects.find(o => o.kind === 'desk')?.x, -2.35);
  });
  test('otočí sedačku o 90 stupňů', () => {
    assert.equal(run('Otoč sedačku o 90 stupňů.').objects.find(o => o.kind === 'sofa')?.rot, Math.PI / 2);
  });
  test('změní lampu na bílou', () => {
    assert.equal(run('Změň barvu lampy na bílou.').objects.find(o => o.kind === 'lamp')?.color, '#ffffff');
  });
  test('přesune dekoraci ke stěně', () => {
    assert.equal(run('Přesuň dekoraci ke stěně.').objects.find(o => o.kind === 'decor')?.z, -0.89);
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
    const resizedDesk = resized?.layout.objects.find(o => o.id === id)!;
    const footprint = getStudioObjectFootprint(resizedDesk);
    const rotatedDepth = Math.abs(Math.sin(resizedDesk.rot)) * footprint.width + Math.abs(Math.cos(resizedDesk.rot)) * footprint.depth;
    assert.ok(resizedDesk.width <= 1.5);
    assert.ok(rotatedDepth <= (resized?.layout.roomDepth ?? 2.5) - 0.1 + 0.001);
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


describe('AI architektonické akce', () => {
  test('AI vytvoří příčku v přesných souřadnicích a vybere ji', () => {
    const result = applyStudioAction(base(), {
      operation: 'add_wall',
      startX: -1.2, startZ: 0.1, endX: 1.4, endZ: 0.1,
      wallHeight: 2.8, thickness: .12, wallMaterial: 'brick',
    }, null);
    assert.ok(result);
    const wall = result.layout.walls.find(item => item.id === result.selectedId);
    assert.ok(wall);
    assert.equal(wall.material, 'brick');
    assert.equal(wall.height, 2.8);
    assert.ok(Math.abs(studioWallLengthForTest(wall) - 2.6) < 1e-9);
  });

  test('AI vloží dveře a okno do konkrétní stěny a ověří jejich polohu', () => {
    const layout = base();
    const wall = layout.walls.find(item => item.id === 'wall-north')!;
    const door = applyStudioAction(layout, {
      operation: 'add_opening', objectId: wall.id, openingType: 'door',
      position: .25, openingWidth: .9, openingHeight: 2.1,
    }, null);
    assert.ok(door);
    assert.equal(door.layout.openings.at(-1)?.type, 'door');
    assert.equal(door.layout.openings.at(-1)?.sillHeight, 0);
    const window = applyStudioAction(door.layout, {
      operation: 'add_opening', objectId: wall.id, openingType: 'window',
      position: .42, openingWidth: 1.2, openingHeight: 1.1, sillHeight: .9,
    }, null);
    assert.ok(window);
    assert.equal(window.layout.openings.length, layout.openings.length + 2);
    assert.equal(window.selectedId, window.layout.openings.at(-1)?.id);
  });

  test('AI odmítne otvor mimo stěnu a překrývající se otvor', () => {
    const layout = base();
    const wall = layout.walls.find(item => item.id === 'wall-north')!;
    assert.equal(applyStudioAction(layout, { operation: 'add_opening', objectId: 'missing-wall', openingType: 'window' }, null), null);
    const existing = layout.openings.find(item => item.wallId === wall.id)!;
    assert.equal(applyStudioAction(layout, {
      operation: 'add_opening', objectId: wall.id, openingType: 'door',
      position: existing.position, openingWidth: .9,
    }, null), null);
  });

  test('AI upraví stěnu a bezpečně odmítne smazání obvodové stěny', () => {
    const layout = base();
    const wall = layout.walls.find(item => item.id === 'wall-custom-0') ?? {
      ...layout.walls[0]!, id: 'wall-custom-0',
      start: { x: -1, z: 0 }, end: { x: 1, z: 0 },
    };
    const customLayout = { ...layout, walls: [...layout.walls, wall] };
    const update = applyStudioAction(customLayout, {
      operation: 'update_wall', objectId: wall.id, wallHeight: 3.2,
      wallMaterial: 'concrete', wallColor: '#777777',
    }, null);
    assert.equal(update?.layout.walls.find(item => item.id === wall.id)?.height, 3.2);
    assert.equal(update?.layout.walls.find(item => item.id === wall.id)?.material, 'concrete');
    assert.equal(applyStudioAction(layout, { operation: 'delete_wall', objectId: 'wall-north' }, null), null);
    const remove = applyStudioAction(customLayout, { operation: 'delete_wall', objectId: wall.id }, null);
    assert.equal(remove?.layout.walls.some(item => item.id === wall.id), false);
  });

  test('AI aktualizuje a odstraňuje otvor podle konkrétního ID', () => {
    const layout = base();
    const opening = layout.openings[0]!;
    const updated = applyStudioAction(layout, {
      operation: 'update_opening', objectId: opening.id, openingWidth: 1.5, sillHeight: 1,
    }, null);
    assert.equal(updated?.layout.openings.find(item => item.id === opening.id)?.width, 1.5);
    const removed = applyStudioAction(updated!.layout, { operation: 'delete_opening', objectId: opening.id }, null);
    assert.equal(removed?.layout.openings.some(item => item.id === opening.id), false);
  });

  test('AI změní druh podlahy a její odstín bez změny stavby', () => {
    const layout = base();
    const result = applyStudioAction(layout, {
      operation: 'floor_style', floorMaterial: 'tile', floorColor: '#dedbd2',
    }, null);
    assert.equal(result?.layout.floorMaterial, 'tile');
    assert.equal(result?.layout.floorColor, '#dedbd2');
    assert.equal(result?.layout.walls.length, layout.walls.length);
    assert.equal(applyStudioAction(layout, { operation: 'floor_style' }, null), null);
  });

  test('AI odmítne zmenšení místnosti, které by nechalo příčku mimo půdorys', () => {
    const layout = base();
    const partition = { ...layout.walls[0]!, id: 'wall-custom-outside', start: { x: 2.5, z: 0 }, end: { x: 3.1, z: 0 } };
    const withPartition = { ...layout, walls: [...layout.walls, partition] };
    assert.equal(applyStudioAction(withPartition, {
      operation: 'room_dimensions', roomWidth: 4, roomDepth: 2.5,
    }, null), null);
    const enlarged = applyStudioAction(withPartition, {
      operation: 'room_dimensions', roomWidth: 8, roomDepth: 3.5,
    }, null);
    assert.ok(enlarged);
    assert.equal(enlarged.layout.walls.some(wall => wall.id === partition.id), true);
  });

  test('AI změní rozměry místnosti bez ztráty příček a omezí nábytek', () => {
    const layout = base();
    const partition = { ...layout.walls[0]!, id: 'wall-custom-0', start: { x: -1, z: 0 }, end: { x: 1, z: 0 } };
    const next = applyStudioAction({ ...layout, walls: [...layout.walls, partition] }, {
      operation: 'room_dimensions', roomWidth: 8, roomDepth: 3.5,
    }, null);
    assert.equal(next?.layout.roomWidth, 8);
    assert.equal(next?.layout.roomDepth, 3.5);
    assert.equal(next?.layout.walls.some(item => item.id === partition.id), true);
    assert.equal(next?.layout.walls.find(item => item.id === 'wall-north')?.end.x, 4);
  });
});

describe('AI vlastní 3D modely', () => {
  const chairParts: StudioPart[] = [
    { shape: 'box', x: 0, y: 0.48, z: 0, width: 0.9, height: 0.16, depth: 0.85, color: '#b88b55', material: 'wood' },
    { shape: 'box', x: 0, y: 0.98, z: -0.34, width: 0.9, height: 0.9, depth: 0.14, color: '#b88b55', material: 'wood' },
    { shape: 'cylinder', x: -0.34, y: 0.22, z: -0.29, width: 0.08, height: 0.44, depth: 0.08, color: '#45352a', material: 'metal' },
    { shape: 'cylinder', x: 0.34, y: 0.22, z: -0.29, width: 0.08, height: 0.44, depth: 0.08, color: '#45352a', material: 'metal' },
    { shape: 'cylinder', x: -0.34, y: 0.22, z: 0.29, width: 0.08, height: 0.44, depth: 0.08, color: '#45352a', material: 'metal' },
    { shape: 'cylinder', x: 0.34, y: 0.22, z: 0.29, width: 0.08, height: 0.44, depth: 0.08, color: '#45352a', material: 'metal' },
  ];

  test('AI vytvoří pojmenovaný model z reálných geometrických dílů', () => {
    const result = applyStudioAction(base(), { operation: 'create_custom', name: 'Dřevěná jídelní židle', parts: chairParts, x: 1.1, z: 0.2 }, null);
    assert.ok(result);
    const chair = result.layout.objects.find(object => object.id === result.selectedId);
    assert.equal(chair?.kind, 'custom');
    assert.equal(chair?.name, 'Dřevěná jídelní židle');
    assert.equal(chair?.parts?.length, 6);
    assert.equal(chair?.x, 1.1);
  });

  test('vlastní model lze obarvit, duplikovat a odstranit', () => {
    const created = applyStudioAction(base(), { operation: 'create_custom', name: 'Židle', parts: chairParts }, null)!;
    const recolored = applyStudioAction(created.layout, { operation: 'style', objectId: created.selectedId!, color: '#ffffff' }, created.selectedId)!;
    const chair = recolored.layout.objects.find(object => object.id === created.selectedId);
    assert.ok(chair?.parts?.every(part => part.color === '#ffffff'));
    const duplicated = applyStudioAction(recolored.layout, { operation: 'duplicate', objectId: created.selectedId! }, created.selectedId)!;
    assert.equal(duplicated.layout.objects.filter(object => object.kind === 'custom').length, 2);
    const deleted = applyStudioAction(duplicated.layout, { operation: 'delete', objectId: created.selectedId! }, duplicated.selectedId)!;
    assert.equal(deleted.layout.objects.some(object => object.id === created.selectedId), false);
  });

  test('odmítne vlastní model s nebezpečným nebo chybným dílem', () => {
    const unsafe = [{ ...chairParts[0], x: 99 }] as StudioPart[];
    const result = applyStudioAction(base(), { operation: 'create_custom', name: 'Neplatný model', parts: unsafe }, null);
    assert.equal(result, null);
  });

  test('odmítne vlastní model bez názvu nebo geometrie', () => {
    assert.equal(applyStudioAction(base(), { operation: 'create_custom', name: 'Prázdný', parts: [] }, null), null);
    assert.equal(applyStudioAction(base(), { operation: 'create_custom', parts: chairParts }, null), null);
  });
});


describe('AI úpravy vlastních modelů', () => {
  const initialParts: StudioPart[] = [
    { shape: 'box', x: 0, y: 0.5, z: 0, width: 0.9, height: 0.18, depth: 0.8, color: '#b88b55', material: 'wood' },
    { shape: 'box', x: 0, y: 1, z: -0.3, width: 0.9, height: 0.9, depth: 0.14, color: '#b88b55', material: 'wood' },
  ];

  test('AI upraví tvar existujícího vlastního modelu bez vytvoření duplikátu', () => {
    const created = applyStudioAction(base(), { operation: 'create_custom', name: 'Židle', parts: initialParts }, null)!;
    const updatedParts = [...initialParts, {
      shape: 'box' as const, x: -0.5, y: 0.75, z: 0, width: 0.12, height: 0.55, depth: 0.7,
      color: '#b88b55', material: 'wood' as const,
    }];
    const updated = applyStudioAction(created.layout, {
      operation: 'update_custom',
      objectId: created.selectedId!,
      name: 'Židle s područkami',
      parts: updatedParts,
    }, created.selectedId);
    assert.ok(updated);
    assert.equal(updated.selectedId, created.selectedId);
    assert.equal(updated.layout.objects.filter(object => object.kind === 'custom').length, 1);
    assert.equal(updated.layout.objects.find(object => object.id === created.selectedId)?.name, 'Židle s područkami');
    assert.equal(updated.layout.objects.find(object => object.id === created.selectedId)?.parts?.length, 3);
  });
});


describe('Katalog, import a export návrhu', () => {
  test('každá položka katalogu vytvoří validní editovatelný model', () => {
    for (const [index, entry] of STUDIO_CATALOG.entries()) {
      const object = createCatalogObject(entry, index);
      const parsed = parseStudioLayout({ env: 'apartment', projectName: 'Test', objects: [object] });
      assert.ok(parsed, 'Neplatný katalogový objekt: ' + entry.id);
      assert.equal(parsed.objects[0]?.kind, 'custom');
      assert.equal(parsed.objects[0]?.name, entry.label);
      assert.ok((parsed.objects[0]?.parts?.length ?? 0) >= 1);
    }
  });

  test('vlastní GLB model je přijat jen pod cestou přihlášeného vlastníka', () => {
    const owner = '12345678-1234-1234-1234-123456789abc';
    const modelId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const scene = {
      env: 'apartment',
      objects: [{
        id: 'glb-' + modelId,
        kind: 'custom',
        name: 'Moderní křeslo',
        assetPath: owner + '/' + modelId + '.glb',
        x: 0, z: 0, rot: 0, color: '#ffffff', variant: 'glb',
        width: 1, height: 1, depth: 1, material: 'standard',
      }],
    };
    assert.ok(parseStudioLayout(scene, owner));
    assert.equal(parseStudioLayout(scene), null);
    assert.equal(parseStudioLayout(scene, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), null);
  });

  test('import validního návrhu zachová scénu a název projektu', () => {
    const source: StudioLayout = {
      env: 'rooftop',
      projectName: 'Ložnice',
      walls: createRoomPerimeterWalls(6.4, 2.5),
      openings: createDefaultRoomOpenings(),
      objects: [createCatalogObject(STUDIO_CATALOG[0]!, 0, 0.5, 0.2)],
    };
    const imported = parseStudioLayout(JSON.parse(JSON.stringify(source)) as unknown);
    assert.ok(imported);
    assert.equal(imported.projectName, 'Ložnice');
    assert.equal(imported.env, 'rooftop');
    assert.equal(imported.objects[0]?.name, 'Postel');
  });

  test('rozměry místnosti lze načíst, ověřit a použít k omezení nábytku', () => {
    const bed = createCatalogObject(STUDIO_CATALOG.find(entry => entry.id === 'bed')!, 0, 5, 5);
    const imported = parseStudioLayout({
      env: 'apartment',
      roomWidth: 4.8,
      roomDepth: 3.2,
      objects: [bed],
    });
    assert.ok(imported);
    assert.equal(imported.roomWidth, 4.8);
    assert.equal(imported.roomDepth, 3.2);
    const footprint = getStudioObjectFootprint(imported.objects[0]!);
    assert.ok(imported.objects[0]!.x + footprint.width / 2 <= 4.8 / 2 + 0.001);
    assert.ok(imported.objects[0]!.z + footprint.depth / 2 <= 3.2 / 2 + 0.001);
    assert.equal(parseStudioLayout({ env: 'apartment', roomWidth: 3.9, roomDepth: 3, objects: [] }), null);
    assert.equal(parseStudioLayout({ env: 'apartment', roomWidth: 6, roomDepth: 8.1, objects: [] }), null);
  });

  test('starší návrhy bez rozměrů a materiálu podlahy zachovají výchozí půdorys', () => {
    const imported = parseStudioLayout({ env: 'apartment', objects: [] });
    assert.ok(imported);
    assert.equal(imported.roomWidth, 6.4);
    assert.equal(imported.roomDepth, 2.5);
    assert.equal(imported.floorMaterial, 'oak');
    assert.equal(imported.floorColor, '#9b8064');
    assert.equal(parseStudioLayout({ env: 'apartment', floorMaterial: 'unknown', objects: [] }), null);
    assert.equal(parseStudioLayout({ env: 'apartment', floorColor: 'red', objects: [] }), null);
  });

  test('import odmítne ID kolidující mezi stěnou, otvorem a nábytkem', () => {
    const object = createCatalogObject(STUDIO_CATALOG[0]!, 0);
    assert.equal(parseStudioLayout({
      env: 'apartment',
      walls: createRoomPerimeterWalls(6.4, 2.5),
      openings: createDefaultRoomOpenings(),
      objects: [{ ...object, id: 'wall-north' }],
    }), null);
    assert.equal(parseStudioLayout({
      env: 'apartment',
      walls: createRoomPerimeterWalls(6.4, 2.5),
      openings: createDefaultRoomOpenings().map(opening => ({ ...opening, id: 'desk-0' })),
      objects: [createStudioObject('desk', 0)],
    }), null);
  });

  test('import odmítne duplicitní ID, překročení limitu a vadnou geometrii', () => {
    const object = createCatalogObject(STUDIO_CATALOG[0]!, 0);
    assert.equal(parseStudioLayout({ env: 'apartment', objects: [object, object] }), null);
    assert.equal(parseStudioLayout({ env: 'apartment', objects: Array.from({ length: 81 }, (_, i) => ({ ...createStudioObject('desk', i), id: 'desk-' + i })) }), null);
    const invalid = { ...object, parts: [{ ...object.parts![0]!, width: 999 }] };
    assert.equal(parseStudioLayout({ env: 'apartment', objects: [invalid] }), null);
  });

  test('půdorys a soupis nábytku se exportují v bezpečném formátu', () => {
    const layout: StudioLayout = {
      env: 'apartment',
      projectName: '<Můj pokoj>',
      roomWidth: 8,
      roomDepth: 4,
      floorMaterial: 'tile',
      floorColor: '#dedbd2',
      walls: createRoomPerimeterWalls(8, 4),
      openings: createDefaultRoomOpenings(),
      objects: [createCatalogObject(STUDIO_CATALOG[0]!, 0)],
    };
    const svg = buildStudioPlanSvg(layout);
    const csv = buildStudioInventoryCsv(layout);
    assert.match(svg, /&lt;Můj pokoj&gt;/);
    assert.match(svg, /Půdorys/);
    assert.match(csv, /Název/);
    assert.match(csv, /Postel/);
    assert.match(svg, /8\.00 m/);
    assert.match(svg, /4\.00 m/);
    assert.match(svg, /měřítko zachováno/);
    assert.match(svg, /Podlaha: tile/);
    assert.match(csv, /Místnost/);
    assert.match(csv, /tile/);
    assert.match(csv, /#dedbd2/);
    const formulaSafeCsv = buildStudioInventoryCsv({ ...layout, projectName: '=HYPERLINK("https://example.invalid","click")' });
    assert.match(formulaSafeCsv, /'=HYPERLINK/);
  });
});


describe('Přenosný ZIP archiv ROOM AI STUDIO', () => {
  test('CRC32 odpovídá standardnímu kontrolnímu součtu', () => {
    assert.equal(studioZipCrc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  });

  test('archiv bezpečně uloží a načte scénu i GLB soubor', () => {
    const scene = new TextEncoder().encode(JSON.stringify({ projectName: 'Testovací pokoj', objects: [] }));
    const model = Uint8Array.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0]);
    const archive = encodeStudioZip([
      { name: 'scene.json', data: scene },
      { name: 'assets/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.glb', data: model },
    ]);
    const result = decodeStudioZip(archive);
    assert.deepEqual(result.get('scene.json'), scene);
    assert.deepEqual(result.get('assets/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.glb'), model);
  });

  test('archiv odmítne cesty mimo povolenou strukturu', () => {
    assert.throws(() => encodeStudioZip([
      { name: 'scene.json', data: new TextEncoder().encode('{}') },
      { name: '../secrets.txt', data: new Uint8Array([1]) },
    ]));
  });

  test('dekodér odmítne poškozený obsah přes CRC32', () => {
    const archive = encodeStudioZip([
      { name: 'scene.json', data: new TextEncoder().encode('{}') },
    ]);
    const broken = archive.slice();
    broken[40] = broken[40]! ^ 0xff;
    assert.throws(() => decodeStudioZip(broken), /Kontrolní součet/);
  });
});

describe('Profesionální šablony místností', () => {
  test('každá šablona vytvoří validní kompletní projekt se stěnami a otvory', () => {
    for (const template of STUDIO_TEMPLATES) {
      const layout = createStudioTemplate(template.id);
      const parsed = parseStudioLayout(JSON.parse(JSON.stringify(layout)) as unknown);
      assert.ok(parsed, 'Šablona není validní: ' + template.id);
      assert.equal(parsed.projectName, template.label);
      assert.equal(parsed.walls.length, 4);
      assert.equal(parsed.openings.length, 2);
      assert.ok(parsed.objects.length >= 4);
      assert.ok(parsed.objects.every(object => Number.isFinite(object.x) && Number.isFinite(object.z)));
    }
  });

  test('šablony mají rozlišitelné názvy, rozměry a vybavení', () => {
    const ids = STUDIO_TEMPLATES.map(template => template.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.notDeepEqual(createStudioTemplate('bedroom').objects.map(object => object.name), createStudioTemplate('office').objects.map(object => object.name));
    assert.ok(createStudioTemplate('kitchen').objects.filter(object => object.name === 'Židle').length >= 4);
  });
});
