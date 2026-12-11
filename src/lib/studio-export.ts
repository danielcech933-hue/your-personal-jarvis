import { getStudioObjectFootprint, type StudioLayout } from './studio-layout';
import { getStudioWallPlanSegments, studioWallLength } from './studio-architecture';

const safeText = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char);
export function buildStudioPlanSvg(layout: StudioLayout) {
  const left = 60, top = 56, width = 1120, height = 438;
  const roomWidth = layout.roomWidth ?? 6.4;
  const roomDepth = layout.roomDepth ?? 2.5;
  const minX = -roomWidth / 2, maxX = roomWidth / 2, minZ = -roomDepth / 2, maxZ = roomDepth / 2;
  const marks = Array.from({ length: 13 }, (_, index) => {
    const x = left + index / 12 * width;
    return `<path d="M ${x} ${top}v${height}" stroke="#d8e0db" stroke-opacity=".13"/><text x="${x}" y="${top + height + 24}" fill="#93a09a" text-anchor="middle" font-size="15">${(minX + index * roomWidth / 12).toFixed(1)}</text>`;
  }).join('');
  const worldToSvg = (point: { x: number; z: number }) => ({
    x: left + (point.x - minX) / roomWidth * width,
    y: top + (point.z - minZ) / roomDepth * height,
  });
  const pointAlongWall = (wall: NonNullable<StudioLayout['walls']>[number], distance: number) => {
    const length = studioWallLength(wall);
    const t = length > 0 ? distance / length : 0;
    return {
      x: wall.start.x + (wall.end.x - wall.start.x) * t,
      z: wall.start.z + (wall.end.z - wall.start.z) * t,
    };
  };
  const walls = (layout.walls ?? []).map(wall => {
    const a = worldToSvg(wall.start);
    const b = worldToSvg(wall.end);
    const strokeWidth = Math.max(8, wall.thickness * Math.min(width / roomWidth, height / roomDepth));
    const segments = getStudioWallPlanSegments(wall, layout.openings ?? []).map(segment => {
      const start = worldToSvg(pointAlongWall(wall, segment.start));
      const end = worldToSvg(pointAlongWall(wall, segment.end));
      return `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="${wall.color}" stroke-width="${strokeWidth}" stroke-linecap="square"/>`;
    }).join('');
    const labelX = (a.x + b.x) / 2;
    const labelY = (a.y + b.y) / 2 - 9;
    return `<g><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#0c1112" stroke-width="${strokeWidth + 4}" stroke-linecap="square"/>${segments}<text x="${labelX}" y="${labelY}" fill="#91dcb9" text-anchor="middle" font-size="12" font-family="Arial">${studioWallLength(wall).toFixed(2)} m</text></g>`;
  }).join('');
  const openings = (layout.openings ?? []).map(opening => {
    const wall = (layout.walls ?? []).find(item => item.id === opening.wallId);
    if (!wall) return '';
    const center = opening.position * studioWallLength(wall);
    const a = worldToSvg(pointAlongWall(wall, Math.max(0, center - opening.width / 2)));
    const b = worldToSvg(pointAlongWall(wall, Math.min(studioWallLength(wall), center + opening.width / 2)));
    const color = opening.type === 'door' ? '#d9c2a3' : '#9cd8ef';
    const markerWidth = Math.max(4, wall.thickness * Math.min(width / roomWidth, height / roomDepth) + 3);
    return `<g><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#222a2b" stroke-width="${markerWidth + 3}"/><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="4"/><text x="${(a.x + b.x) / 2}" y="${(a.y + b.y) / 2 - 7}" fill="${color}" font-size="10" text-anchor="middle">${opening.type === 'door' ? 'DVEŘE' : 'OKNO'}</text></g>`;
  }).join('');
  const objects = layout.objects.map(object => {
    const bounds = getStudioObjectFootprint(object);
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
<text x="60" y="505" fill="#93a09a" font-size="14" font-family="Arial">Rozměry návrhové plochy: ${roomWidth.toFixed(1)} × ${roomDepth.toFixed(1)} m · Souřadnice v metrech</text>
<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#222a2b" stroke="#d8e0db" stroke-width="5"/>${marks}${walls}${objects}${openings}
<text x="${left}" y="518" fill="#93a09a" font-size="12" font-family="Arial">Vygenerováno v ROOM AI STUDIO</text></svg>`;
}

export function buildStudioInventoryCsv(layout: StudioLayout) {
  const quote = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
  const rows = [
    ['Kategorie', 'Název', 'Typ', 'X / délka (m)', 'Z (m)', 'Rotace (°)', 'Šířka / tloušťka (m)', 'Výška (m)', 'Hloubka (m)', 'Materiál', 'Barva', 'Počet dílů'],
    ...layout.objects.map(object => [
      'Nábytek',
      object.kind === 'custom' ? object.name ?? 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace',
      object.kind, object.x.toFixed(2), object.z.toFixed(2), (object.rot * 180 / Math.PI).toFixed(1),
      object.width.toFixed(2), object.height.toFixed(2), object.depth.toFixed(2),
      object.material, object.color, object.parts?.length ?? '',
    ]),
    ...(layout.walls ?? []).map(wall => [
      'Stavba', 'Stěna', wall.id, studioWallLength(wall).toFixed(2), '',
      (Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x) * 180 / Math.PI).toFixed(1),
      wall.thickness.toFixed(2), wall.height.toFixed(2), '',
      wall.material, wall.color, '',
    ]),
    ...(layout.openings ?? []).map(opening => [
      'Otvor', opening.type === 'door' ? 'Dveře' : 'Okno', opening.wallId, (opening.position * studioWallLength((layout.walls ?? []).find(wall => wall.id === opening.wallId)!)).toFixed(2), '',
      '', opening.width.toFixed(2), opening.height.toFixed(2), opening.sillHeight.toFixed(2),
      '', '', '',
    ]),
  ];
  return '\uFEFF' + rows.map(row => row.map(quote).join(';')).join('\r\n');
}
