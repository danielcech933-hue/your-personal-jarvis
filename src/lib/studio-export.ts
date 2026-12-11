import type { StudioLayout, StudioObject } from './studio-layout';

const safeText = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char);
const footprint = (object: StudioObject) => ({
  width: (object.kind === 'desk' ? 1.7 : object.kind === 'sofa' ? 1.8 : object.kind === 'custom' ? .95 : .85) * object.width,
  depth: (object.kind === 'sofa' ? .9 : object.kind === 'desk' ? .72 : object.kind === 'custom' ? .78 : .72) * object.depth,
});

export function buildStudioPlanSvg(layout: StudioLayout) {
  const left = 60, top = 56, width = 1120, height = 438;
  const minX = -3.2, maxX = 3.2, minZ = -1.3, maxZ = 1.2;
  const marks = Array.from({ length: 13 }, (_, index) => {
    const x = left + index / 12 * width;
    return `<path d="M ${x} ${top}v${height}" stroke="#d8e0db" stroke-opacity=".13"/><text x="${x}" y="${top + height + 24}" fill="#93a09a" text-anchor="middle" font-size="15">${(-3.2 + index * .5333).toFixed(1)}</text>`;
  }).join('');
  const objects = layout.objects.map(object => {
    const bounds = footprint(object);
    const x = left + (object.x - minX) / (maxX - minX) * width;
    const y = top + (object.z - minZ) / (maxZ - minZ) * height;
    const w = bounds.width / (maxX - minX) * width;
    const h = bounds.depth / (maxZ - minZ) * height;
    const label = object.kind === 'custom' ? object.name ?? 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace';
    return `<g transform="translate(${x} ${y}) rotate(${-object.rot * 180 / Math.PI})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="9" fill="${object.color}" fill-opacity=".85" stroke="#fff" stroke-opacity=".75" stroke-width="2"/><text x="0" y="5" font-size="15" font-weight="700" text-anchor="middle" fill="#101819">${safeText(label)}</text></g>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="610" viewBox="0 0 1280 610">
<rect width="1280" height="610" fill="#171c20"/><text x="60" y="34" fill="#eaf0ec" font-size="22" font-family="Arial" font-weight="700">${safeText(layout.projectName ?? 'Můj pokoj')} · Půdorys</text>
<text x="60" y="505" fill="#93a09a" font-size="14" font-family="Arial">Rozměry návrhové plochy: 6,4 × 2,5 m · Souřadnice v metrech</text>
<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#222a2b" stroke="#d8e0db" stroke-width="5"/>${marks}${objects}
<text x="${left}" y="518" fill="#93a09a" font-size="12" font-family="Arial">Vygenerováno v ROOM AI STUDIO</text></svg>`;
}

export function buildStudioInventoryCsv(layout: StudioLayout) {
  const quote = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const rows = [
    ['Název', 'Typ', 'X (m)', 'Z (m)', 'Rotace (°)', 'Měřítko šířky', 'Měřítko výšky', 'Měřítko hloubky', 'Materiál', 'Barva', 'Počet dílů'],
    ...layout.objects.map(object => [
      object.kind === 'custom' ? object.name ?? 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace',
      object.kind, object.x.toFixed(2), object.z.toFixed(2), (object.rot * 180 / Math.PI).toFixed(1),
      object.width.toFixed(2), object.height.toFixed(2), object.depth.toFixed(2),
      object.material, object.color, object.parts?.length ?? '',
    ]),
  ];
  return '\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n');
}
