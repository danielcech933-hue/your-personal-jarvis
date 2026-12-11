import { constrainObject, createStudioObject, type StudioLayout, type StudioObject } from './studio-layout';
import { createDefaultRoomOpenings, createRoomPerimeterWalls } from './studio-architecture';
import { STUDIO_CATALOG, createCatalogObject, type StudioCatalogId } from './studio-catalog';

export type StudioTemplateId = 'living-room' | 'bedroom' | 'office' | 'kitchen';

export const STUDIO_TEMPLATES: Array<{
  id: StudioTemplateId;
  label: string;
  description: string;
  width: number;
  depth: number;
}> = [
  { id: 'living-room', label: 'Obývací pokoj', description: 'Sedačka, TV sestava, koberec a konferenční stolek.', width: 6.8, depth: 4.8 },
  { id: 'bedroom', label: 'Ložnice', description: 'Postel, noční stolky, šatní skříň a komoda.', width: 5.4, depth: 4.2 },
  { id: 'office', label: 'Pracovna', description: 'Pracovní stůl, ergonomická židle a knihovna.', width: 5, depth: 3.8 },
  { id: 'kitchen', label: 'Jídelna', description: 'Jídelní stůl se čtyřmi židlemi a volným průchodem.', width: 5.8, depth: 4.2 },
];

function catalogObject(id: StudioCatalogId, index: number, x: number, z: number) {
  const entry = STUDIO_CATALOG.find(item => item.id === id);
  if (!entry) throw new Error('Missing ROOM AI STUDIO catalog entry: ' + id);
  return createCatalogObject(entry, index, x, z);
}

export function createStudioTemplate(id: StudioTemplateId): StudioLayout {
  const template = STUDIO_TEMPLATES.find(item => item.id === id);
  if (!template) throw new Error('Neznámá šablona místnosti.');
  const objects: StudioObject[] = [];
  const addCatalog = (catalogId: StudioCatalogId, x: number, z: number) => {
    objects.push(catalogObject(catalogId, objects.length, x, z));
  };
  if (id === 'living-room') {
    const sofa = createStudioObject('sofa', 0);
    sofa.x = 0;
    sofa.z = -1.15;
    sofa.color = '#a58a76';
    objects.push(sofa);
    addCatalog('coffee-table', 0, .35);
    addCatalog('tv-unit', 0, -2.05);
    addCatalog('rug', 0, .15);
    addCatalog('plant', -2.7, -1.65);
  } else if (id === 'bedroom') {
    addCatalog('bed', 0, -.35);
    addCatalog('wardrobe', -1.9, -1.35);
    addCatalog('nightstand', -1.05, -.35);
    addCatalog('nightstand', 1.05, -.35);
    addCatalog('dresser', 1.95, -1.3);
    addCatalog('plant', 2.25, 1.45);
  } else if (id === 'office') {
    const desk = createStudioObject('desk', 0);
    desk.x = 0;
    desk.z = -1.15;
    desk.variant = 'wood';
    desk.color = '#98714f';
    objects.push(desk);
    addCatalog('desk-chair', 0, -.05);
    addCatalog('bookshelf', -1.95, -1.35);
    addCatalog('chair', 1.95, .15);
    addCatalog('plant', 1.95, -1.5);
    addCatalog('rug', 0, .9);
  } else {
    addCatalog('dining-table', 0, -.1);
    addCatalog('chair', -1.15, -.1);
    addCatalog('chair', 1.15, -.1);
    addCatalog('chair', 0, 1.05);
    addCatalog('chair', 0, -1.25);
    addCatalog('plant', -2.25, -1.55);
  }
  const openings = createDefaultRoomOpenings().map(opening => ({
    ...opening,
    position: opening.type === 'window' ? .68 : .5,
  }));
  return {
    env: 'apartment',
    projectName: template.label,
    floorMaterial: id === 'office' ? 'concrete' : id === 'kitchen' ? 'tile' : 'oak',
    floorColor: id === 'kitchen' ? '#d9d4c9' : id === 'office' ? '#a8a39b' : '#9b8064',
    roomWidth: template.width,
    roomDepth: template.depth,
    walls: createRoomPerimeterWalls(template.width, template.depth),
    openings,
    objects: objects.map(object => constrainObject(object, template.width, template.depth)),
  };
}
