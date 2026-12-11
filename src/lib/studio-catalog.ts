import type { StudioObject, StudioPart } from './studio-layout';

export type StudioCatalogId =
  | 'bed' | 'wardrobe' | 'chair' | 'dining-table' | 'coffee-table'
  | 'bookshelf' | 'tv-unit' | 'rug' | 'plant' | 'dresser'
  | 'nightstand' | 'desk-chair';

export type StudioCatalogEntry = {
  id: StudioCatalogId;
  label: string;
  category: 'Ložnice' | 'Obývací pokoj' | 'Pracovna' | 'Dekorace';
  icon: string;
  parts: StudioPart[];
};

const box = (x: number, y: number, z: number, width: number, height: number, depth: number, color = '#b88b55', material: StudioPart['material'] = 'wood'): StudioPart => ({ shape: 'box', x, y, z, width, height, depth, color, material });
const cylinder = (x: number, y: number, z: number, width: number, height: number, depth: number, color = '#5b4636', material: StudioPart['material'] = 'wood'): StudioPart => ({ shape: 'cylinder', x, y, z, width, height, depth, color, material });
const sphere = (x: number, y: number, z: number, width: number, height: number, depth: number, color = '#3f7855'): StudioPart => ({ shape: 'sphere', x, y, z, width, height, depth, color, material: 'standard' });

export const STUDIO_CATALOG: StudioCatalogEntry[] = [
  { id: 'bed', label: 'Postel', category: 'Ložnice', icon: 'bed', parts: [
    box(0, .28, 0, 1.55, .28, 2.05), box(0, .48, .02, 1.48, .2, 1.92, '#e8e2d8', 'standard'),
    box(0, .78, -.94, 1.58, .92, .16), box(-.43, .62, -.54, .52, .12, .38, '#f4eee6', 'standard'),
    box(.43, .62, -.54, .52, .12, .38, '#f4eee6', 'standard'),
    box(-.66, .16, -.86, .08, .3, .08), box(.66, .16, -.86, .08, .3, .08),
    box(-.66, .16, .86, .08, .3, .08), box(.66, .16, .86, .08, .3, .08),
  ] },
  { id: 'wardrobe', label: 'Skříň', category: 'Ložnice', icon: 'wardrobe', parts: [
    box(0, 1.05, 0, 1.45, 2.1, .62, '#c6a47b'), box(-.36, 1.05, .32, .68, 1.92, .035, '#d6bb98'),
    box(.36, 1.05, .32, .68, 1.92, .035, '#d6bb98'), cylinder(-.08, 1.05, .36, .035, .12, .035, '#bca36f', 'metal'),
    cylinder(.08, 1.05, .36, .035, .12, .035, '#bca36f', 'metal'),
    box(0, 2.12, 0, 1.5, .08, .68), box(-.58, .08, -.22, .08, .16, .08), box(.58, .08, -.22, .08, .16, .08),
  ] },
  { id: 'chair', label: 'Židle', category: 'Pracovna', icon: 'chair', parts: [
    box(0, .52, 0, .58, .13, .58, '#577d72', 'standard'), box(0, .94, -.24, .58, .82, .12, '#577d72', 'standard'),
    cylinder(-.22, .25, -.2, .07, .5, .07, '#303943', 'metal'), cylinder(.22, .25, -.2, .07, .5, .07, '#303943', 'metal'),
    cylinder(-.22, .25, .2, .07, .5, .07, '#303943', 'metal'), cylinder(.22, .25, .2, .07, .5, .07, '#303943', 'metal'),
  ] },
  { id: 'dining-table', label: 'Jídelní stůl', category: 'Obývací pokoj', icon: 'table', parts: [
    box(0, .76, 0, 1.65, .1, 1.05, '#9a7049'), box(-.72, .37, -.42, .09, .74, .09),
    box(.72, .37, -.42, .09, .74, .09), box(-.72, .37, .42, .09, .74, .09), box(.72, .37, .42, .09, .74, .09),
  ] },
  { id: 'coffee-table', label: 'Konferenční stolek', category: 'Obývací pokoj', icon: 'table', parts: [
    box(0, .43, 0, 1.05, .09, .62, '#9a7049'), box(-.43, .21, -.22, .06, .42, .06),
    box(.43, .21, -.22, .06, .42, .06), box(-.43, .21, .22, .06, .42, .06), box(.43, .21, .22, .06, .42, .06),
  ] },
  { id: 'bookshelf', label: 'Knihovna', category: 'Pracovna', icon: 'books', parts: [
    box(-.48, .95, 0, .09, 1.9, .38), box(.48, .95, 0, .09, 1.9, .38),
    box(0, 1.88, 0, 1.02, .09, .4), box(0, .98, 0, 1.02, .08, .4), box(0, .08, 0, 1.02, .09, .4),
    box(0, 1.43, 0, .96, .05, .36), box(0, .52, 0, .96, .05, .36),
    box(-.25, 1.17, .02, .12, .35, .22, '#547a95', 'standard'), box(.02, 1.17, .02, .12, .35, .22, '#9e6649', 'standard'),
    box(.28, .71, .02, .12, .35, .22, '#5e876b', 'standard'),
  ] },
  { id: 'tv-unit', label: 'TV stolek', category: 'Obývací pokoj', icon: 'tv', parts: [
    box(0, .35, 0, 1.6, .48, .5, '#8a6343'), box(0, .62, .27, 1.68, .06, .54, '#b98a5b'),
    box(-.48, .35, .26, .04, .34, .03, '#d0b18c'), box(.48, .35, .26, .04, .34, .03, '#d0b18c'),
    box(0, 1.35, -.06, 1.28, 1.12, .07, '#14191f', 'metal'), box(0, .81, -.06, .08, .18, .08, '#343a42', 'metal'),
    box(0, .7, -.06, .42, .04, .2, '#343a42', 'metal'),
  ] },
  { id: 'rug', label: 'Koberec', category: 'Dekorace', icon: 'rug', parts: [
    box(0, .015, 0, 1.9, .03, 1.35, '#9c7770', 'standard'),
    box(0, .033, 0, 1.72, .008, 1.17, '#c6a58e', 'standard'),
  ] },
  { id: 'plant', label: 'Pokojová rostlina', category: 'Dekorace', icon: 'plant', parts: [
    cylinder(0, .2, 0, .44, .4, .44, '#a66f4c', 'standard'),
    cylinder(0, .42, 0, .38, .04, .38, '#483c31', 'standard'),
    cylinder(0, .84, 0, .07, .85, .07, '#557b4d', 'standard'),
    sphere(-.2, .85, 0, .48, .65, .34), sphere(.2, 1.05, .02, .48, .72, .34),
    sphere(0, 1.27, -.08, .4, .68, .34), sphere(0, .84, .2, .42, .62, .36),
  ] },
  { id: 'dresser', label: 'Komoda', category: 'Ložnice', icon: 'dresser', parts: [
    box(0, .48, 0, 1.3, .92, .58, '#a87d55'), box(0, .97, .31, 1.36, .08, .64, '#c39a70'),
    box(-.43, .68, .3, .39, .3, .035, '#d2b18a'), box(.43, .68, .3, .39, .3, .035, '#d2b18a'),
    box(-.43, .28, .3, .39, .3, .035, '#d2b18a'), box(.43, .28, .3, .39, .3, .035, '#d2b18a'),
    cylinder(-.43, .68, .34, .025, .08, .025, '#b7a074', 'metal'),
    cylinder(.43, .68, .34, .025, .08, .025, '#b7a074', 'metal'),
  ] },
  { id: 'nightstand', label: 'Noční stolek', category: 'Ložnice', icon: 'nightstand', parts: [
    box(0, .4, 0, .55, .72, .48, '#9d7651'), box(0, .79, .25, .6, .07, .52, '#c19c72'),
    box(0, .55, .25, .48, .24, .035, '#d2b18a'), cylinder(0, .55, .29, .025, .07, .025, '#b7a074', 'metal'),
    box(-.22, .05, -.17, .05, .1, .05), box(.22, .05, -.17, .05, .1, .05),
    box(-.22, .05, .17, .05, .1, .05), box(.22, .05, .17, .05, .1, .05),
  ] },
  { id: 'desk-chair', label: 'Kancelářská židle', category: 'Pracovna', icon: 'chair', parts: [
    box(0, .72, -.2, .62, .58, .12, '#303d4b', 'standard'), box(0, .45, .05, .66, .13, .66, '#303d4b', 'standard'),
    cylinder(0, .2, .05, .08, .42, .08, '#687784', 'metal'),
    cylinder(-.25, .08, -.2, .05, .16, .05, '#222831', 'metal'), cylinder(.25, .08, -.2, .05, .16, .05, '#222831', 'metal'),
    cylinder(-.25, .08, .3, .05, .16, .05, '#222831', 'metal'), cylinder(.25, .08, .3, .05, .16, .05, '#222831', 'metal'),
  ] },
];

export function createCatalogObject(entry: StudioCatalogEntry, index: number, x?: number, z?: number): StudioObject {
  return {
    id: 'catalog-' + entry.id + '-' + index,
    kind: 'custom',
    name: entry.label,
    parts: entry.parts.map(part => ({ ...part })),
    x: x ?? Math.max(-2.6, Math.min(2.6, ((index % 5) - 2) * .85)),
    z: z ?? Math.max(-.95, Math.min(.95, Math.floor(index / 5) * .65 - .3)),
    rot: 0,
    color: entry.parts[0]?.color ?? '#b88b55',
    variant: 'catalog',
    width: 1,
    height: 1,
    depth: 1,
    material: 'standard',
  };
}
