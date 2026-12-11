import { useEffect, useRef, useState } from 'react';
import { getStudioObjectFootprint, type StudioLayout } from '@/lib/studio-layout';
import {
  getStudioWallPlanSegments,
  studioWallLength,
  type StudioPoint,
  type StudioOpening,
  type StudioWall,
} from '@/lib/studio-architecture';

import { draftWallEnd, isPerimeterWall, snapPlanPoint, wallAngle } from '@/lib/studio-spatial';

export type StudioPlanTool = 'select' | 'wall' | 'door' | 'window';

type Props = {
  layout: StudioLayout;
  selectedId: string | null;
  tool: StudioPlanTool;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, z: number) => void;
  onMoveWallPoint: (id: string, endpoint: 'start' | 'end', point: StudioPoint) => void;
  onAddWall: (start: StudioPoint, end: StudioPoint) => void;
  onAddOpening: (point: StudioPoint, type: StudioOpening['type']) => void;
  onMoveStart?: () => void;
  onMoveEnd?: () => void;
  snapToGrid?: boolean;
  gridStep?: number;
};

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 300;
const MARGIN_LEFT = 40;
const MARGIN_TOP = 34;
const MAX_WIDTH = 560;
const MAX_HEIGHT = 218;

export function StudioPlanView({
  layout,
  selectedId,
  tool,
  onSelect,
  onMove,
  onMoveWallPoint,
  onAddWall,
  onAddOpening,
  onMoveStart,
  onMoveEnd,
  snapToGrid = true,
  gridStep = .1,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<string | null>(null);
  const wallPointDragging = useRef<{ id: string; endpoint: 'start' | 'end' } | null>(null);
  const dragOffset = useRef({ x: 0, z: 0 });
  const dragStarted = useRef(false);
  const activePointer = useRef<number | null>(null);
  const previewRef = useRef<{ start: StudioPoint; end: StudioPoint } | null>(null);
  const [snapHint, setSnapHint] = useState('');
  const drawingStart = useRef<StudioPoint | null>(null);
  const [wallPreview, setWallPreview] = useState<{ start: StudioPoint; end: StudioPoint } | null>(null);

  const roomWidth = layout.roomWidth ?? 6.4;
  const roomDepth = layout.roomDepth ?? 2.5;
  const minX = -roomWidth / 2;
  const maxX = roomWidth / 2;
  const minZ = -roomDepth / 2;
  const maxZ = roomDepth / 2;
  const metresToPixels = Math.min(MAX_WIDTH / roomWidth, MAX_HEIGHT / roomDepth);
  const WIDTH = roomWidth * metresToPixels;
  const HEIGHT = roomDepth * metresToPixels;
  const LEFT = MARGIN_LEFT + (MAX_WIDTH - WIDTH) / 2;
  const TOP = MARGIN_TOP + (MAX_HEIGHT - HEIGHT) / 2;
  const patternWidth = WIDTH / Math.max(1, Math.round(roomWidth * 2));
  const patternHeight = HEIGHT / Math.max(1, Math.round(roomDepth * 2));

  const snapPoint = (point: StudioPoint) => snapPlanPoint(point, snapToGrid ? gridStep : 0, roomWidth, roomDepth);

  const snapWallEndpoint = (point: StudioPoint, threshold = 0.16): StudioPoint => {
    const endpoints = (layout.walls ?? []).flatMap(wall => [wall.start, wall.end]);
    const nearest = endpoints
      .map(endpoint => ({ endpoint, distance: Math.hypot(point.x - endpoint.x, point.z - endpoint.z) }))
      .filter(candidate => candidate.distance <= threshold)
      .sort((a, b) => a.distance - b.distance)[0];
    return nearest?.endpoint ?? point;
  };

  const pointToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const transformed = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    const px = transformed.x, py = transformed.y;
    const x = minX + ((px - LEFT) / WIDTH) * roomWidth;
    const z = minZ + ((py - TOP) / HEIGHT) * roomDepth;
    return snapPoint({
      x: Math.max(minX, Math.min(maxX, x)),
      z: Math.max(minZ, Math.min(maxZ, z)),
    });
  };

  const worldToScreen = (point: StudioPoint) => ({
    x: LEFT + ((point.x - minX) / roomWidth) * WIDTH,
    y: TOP + ((point.z - minZ) / roomDepth) * HEIGHT,
  });

  const finish = (cancel = false) => {
    const preview = previewRef.current;
    previewRef.current = null;
    drawingStart.current = null;
    if (!cancel && preview && Math.hypot(preview.end.x - preview.start.x, preview.end.z - preview.start.z) >= .4) onAddWall(preview.start, preview.end);
    if (dragStarted.current) onMoveEnd?.();
    dragStarted.current = false;
    dragging.current = null;
    wallPointDragging.current = null;
    const pointer = activePointer.current;
    activePointer.current = null;
    if (pointer !== null && svgRef.current?.hasPointerCapture(pointer)) svgRef.current.releasePointerCapture(pointer);
    setWallPreview(null);
    setSnapHint('');
  };

  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === 'Escape') finish(true);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  });
  useEffect(() => { finish(true); }, [tool]);

  const pointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || activePointer.current !== null) return;
    const point = pointToWorld(event.clientX, event.clientY);
    if (!point) return;
    if (tool === 'wall') {
      event.preventDefault();
      const start = snapWallEndpoint(point);
      drawingStart.current = start;
      previewRef.current = { start, end: start };
      setWallPreview(previewRef.current);
      activePointer.current = event.pointerId;
      svgRef.current?.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === 'door' || tool === 'window') {
      event.preventDefault();
      onAddOpening(point, tool);
      return;
    }
    onSelect(null);
  };

  const pointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (activePointer.current !== null && activePointer.current !== event.pointerId) return;
    const point = pointToWorld(event.clientX, event.clientY);
    if (!point) return;
    if (drawingStart.current) {
      const result = draftWallEnd(drawingStart.current, point, layout.walls.flatMap(wall => [wall.start, wall.end]), snapToGrid ? gridStep : 0, roomWidth, roomDepth, event.shiftKey);
      previewRef.current = { start: drawingStart.current, end: result.point };
      setWallPreview(previewRef.current);
      setSnapHint(result.snapped);
      return;
    }
    const wallHandle = wallPointDragging.current;
    if (wallHandle) {
      onMoveWallPoint(wallHandle.id, wallHandle.endpoint, point);
      return;
    }
    const id = dragging.current;
    if (!id) return;
    const x = point.x - dragOffset.current.x;
    const z = point.z - dragOffset.current.z;
    if (!dragStarted.current) {
      onMoveStart?.();
      dragStarted.current = true;
    }
    onMove(id, x, z);
  };

  const startObject = (event: React.PointerEvent<SVGGElement>, id: string) => {
    if (tool !== 'select' || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    if (activePointer.current !== null) return;
    activePointer.current = event.pointerId;
    dragging.current = id;
    svgRef.current?.setPointerCapture(event.pointerId);
    onSelect(id);
    const point = pointToWorld(event.clientX, event.clientY);
    const object = layout.objects.find(item => item.id === id);
    if (point && object) dragOffset.current = { x: point.x - object.x, z: point.z - object.z };
  };

  const startWallPoint = (event: React.PointerEvent<SVGCircleElement>, id: string, endpoint: 'start' | 'end') => {
    if (tool !== 'select' || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    if (activePointer.current !== null) return;
    activePointer.current = event.pointerId;
    wallPointDragging.current = { id, endpoint };
    svgRef.current?.setPointerCapture(event.pointerId);
    onSelect(id);
    if (!dragStarted.current) {
      onMoveStart?.();
      dragStarted.current = true;
    }
  };

  const pointOnWall = (wall: StudioWall, distance: number) => {
    const length = studioWallLength(wall);
    const ratio = length > 0 ? distance / length : 0;
    return {
      x: wall.start.x + (wall.end.x - wall.start.x) * ratio,
      z: wall.start.z + (wall.end.z - wall.start.z) * ratio,
    };
  };

  const openingMarker = (wall: StudioWall, opening: StudioOpening) => {
    const length = studioWallLength(wall);
    const center = opening.position * length;
    const start = pointOnWall(wall, Math.max(0, center - opening.width / 2));
    const end = pointOnWall(wall, Math.min(length, center + opening.width / 2));
    const a = worldToScreen(start);
    const b = worldToScreen(end);
    const isSelected = selectedId === opening.id;
    return <g key={opening.id} role="button" tabIndex={0} aria-label={`${opening.type === 'door' ? 'Dveře' : 'Okno'} ${opening.width.toFixed(2)} metrů`} onKeyDown={event => { if (event.key === 'Enter') onSelect(opening.id); }} onPointerDown={event => {
      event.stopPropagation();
      if (tool === 'select') onSelect(opening.id);
    }} style={{ cursor: tool === 'select' ? 'pointer' : 'crosshair' }}>
      <title>{opening.type === 'door' ? 'Dveře' : 'Okno'} · {opening.width.toFixed(2)} m</title>
      {isSelected && <text className="studio-plan-wall-label" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 24} textAnchor="middle" fontSize="10">{opening.type === 'door' ? 'Dveře' : 'Okno'} · {opening.width.toFixed(2)} m</text>}
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}
        stroke="var(--plan-floor)" strokeWidth={wall.thickness * metresToPixels + 3} strokeLinecap="butt" />
      {opening.type === 'window'
        ? (() => {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const segment = Math.max(1, Math.hypot(dx, dy));
            const nx = -dy / segment * 3;
            const ny = dx / segment * 3;
            return <g>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                stroke={isSelected ? 'var(--primary)' : 'var(--plan-window)'} strokeWidth={isSelected ? 5 : 3} />
              <line x1={a.x + nx} y1={a.y + ny} x2={b.x + nx} y2={b.y + ny} stroke="var(--plan-window)" strokeWidth="1" />
            </g>;
          })()
        : (() => {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const radius = Math.max(1, Math.hypot(dx, dy));
            const openEnd = { x: a.x - dy / radius * radius, y: a.y + dx / radius * radius };
            return <g>
              <line x1={a.x} y1={a.y} x2={openEnd.x} y2={openEnd.y}
                stroke={isSelected ? 'var(--primary)' : 'var(--plan-door)'} strokeWidth={isSelected ? 4 : 2} />
              <path d={`M ${b.x} ${b.y} A ${radius} ${radius} 0 0 1 ${openEnd.x} ${openEnd.y}`}
                fill="none" stroke={isSelected ? 'var(--primary)' : 'var(--plan-door)'} strokeWidth="1.25" strokeDasharray="3 2" />
              <circle cx={a.x} cy={a.y} r="3" fill="var(--plan-door)" />
            </g>;
          })()}
    </g>;
  };

  return <div className="studio-plan-wrap">
    <div className="studio-plan-meta">
      <span>PŮDORYS MÍSTNOSTI</span>
      <strong>{roomWidth.toFixed(1).replace('.', ',')} × {roomDepth.toFixed(1).replace('.', ',')} m</strong>
      <span>Aktivní nástroj: {tool === 'wall' ? 'Stěna' : tool === 'door' ? 'Dveře' : tool === 'window' ? 'Okno' : 'Výběr'} · Mřížka {snapToGrid ? `${gridStep * 100} cm` : 'bez přichycení'}</span>
      <span>{tool === 'wall' ? 'Klikni a táhni pro nakreslení stěny' : tool === 'door' ? 'Klikni na stěnu pro vložení dveří' : tool === 'window' ? 'Klikni na stěnu pro vložení okna' : 'Vyber a upravuj stěny, otvory i nábytek'}</span>
    </div>
    <svg
      ref={svgRef}
      className="studio-plan-svg"
      preserveAspectRatio="xMidYMid meet"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="img"
      aria-label="Půdorys místnosti, stěn, dveří, oken a nábytku"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={event => { if (activePointer.current === event.pointerId) { pointerMove(event); finish(); } }}
      onPointerCancel={event => { if (activePointer.current === event.pointerId) finish(true); }}
      onLostPointerCapture={() => { if (activePointer.current !== null) finish(true); }}
    >
      <defs>
        <pattern id="studio-plan-grid" width={patternWidth} height={patternHeight} patternUnits="userSpaceOnUse">
          <path d={`M ${patternWidth} 0 L 0 0 0 ${patternHeight}`} fill="none" stroke="var(--plan-grid)" strokeWidth="1" opacity=".55" />
        </pattern>
        <filter id="studio-plan-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="var(--plan-shadow)" floodOpacity=".35" />
        </filter>
      </defs>
      <rect x="0" y="0" width={VIEW_WIDTH} height={VIEW_HEIGHT} rx="10" fill="var(--background)" />
      <rect x={LEFT} y={TOP} width={WIDTH} height={HEIGHT} rx="2" fill="var(--plan-floor)" />
      <rect x={LEFT} y={TOP} width={WIDTH} height={HEIGHT} fill="url(#studio-plan-grid)" />
      <g fill="none" stroke="var(--muted-foreground)" strokeWidth="1">
        <line x1={LEFT} y1={TOP - 10} x2={LEFT + WIDTH} y2={TOP - 10} />
        <path d={`M ${LEFT} ${TOP - 15} v10 M ${LEFT + WIDTH} ${TOP - 15} v10`} />
        <line x1={LEFT - 12} y1={TOP} x2={LEFT - 12} y2={TOP + HEIGHT} />
        <path d={`M ${LEFT - 17} ${TOP} h10 M ${LEFT - 17} ${TOP + HEIGHT} h10`} />
      </g>
      <text x={LEFT + WIDTH / 2} y={TOP - 15} fill="var(--primary)" textAnchor="middle" fontSize="9">{roomWidth.toFixed(2)} m</text>
      <text x="12" y={TOP + HEIGHT / 2} transform={`rotate(-90 12 ${TOP + HEIGHT / 2})`} fill="var(--primary)" textAnchor="middle" fontSize="9">{roomDepth.toFixed(2)} m</text>
      <g transform={`translate(${VIEW_WIDTH - 22} 22)`}>
        <path d="M 0 10 L 0 -7 M -5 -1 L 0 -8 L 5 -1" fill="none" stroke="var(--primary)" strokeWidth="1.5" />
        <text x="0" y="20" fill="var(--primary)" fontSize="8" textAnchor="middle">SEVER</text>
      </g>

      {Array.from({ length: 7 }, (_, index) => {
        const x = LEFT + (index / 6) * WIDTH;
        return <g key={'x-' + index}>
          <path d={`M ${x} ${TOP - 5} v5`} stroke="var(--primary)" />
          <text x={x} y={TOP + HEIGHT + 18} textAnchor="middle" fill="var(--muted-foreground)" fontSize="9">
            {(minX + index * roomWidth / 6).toFixed(1)}
          </text>
        </g>;
      })}
      <text x="14" y={TOP + HEIGHT / 2} transform={`rotate(-90 14 ${TOP + HEIGHT / 2})`} fill="var(--muted-foreground)" fontSize="9" textAnchor="middle">Z · metry</text>

      {(layout.walls ?? []).map((wall, wallIndex) => {
        const segments = getStudioWallPlanSegments(wall, layout.openings ?? []);
        const start = worldToScreen(wall.start);
        const end = worldToScreen(wall.end);
        const selected = selectedId === wall.id;
        const hostSelected = layout.openings.some(opening => opening.id === selectedId && opening.wallId === wall.id);
        const perimeter = isPerimeterWall(wall.id);
        const strokeWidth = Math.max(perimeter ? 8 : 4, wall.thickness * metresToPixels * (perimeter ? 1 : .7));
        return <g key={wall.id} role="button" tabIndex={0} aria-label={`S${wallIndex + 1}, ${perimeter ? 'obvod' : 'příčka'}, ${studioWallLength(wall).toFixed(2)} metrů`} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(wall.id); } }} onPointerDown={event => {
          if (tool === 'wall') return;
          event.stopPropagation();
          if (tool === 'select') onSelect(wall.id);
          else if (tool === 'door' || tool === 'window') {
            const point = pointToWorld(event.clientX, event.clientY);
            if (point) onAddOpening(point, tool);
          }
        }} style={{ cursor: tool === 'select' ? 'pointer' : 'crosshair' }}>
          <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="var(--plan-outline)" strokeWidth={strokeWidth + 4} strokeLinecap="square" />
          {segments.map((segment, index) => {
            const a = worldToScreen(pointOnWall(wall, segment.start));
            const b = worldToScreen(pointOnWall(wall, segment.end));
            return <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={selected || hostSelected ? 'var(--primary)' : perimeter ? 'var(--plan-perimeter)' : 'var(--plan-partition)'} strokeWidth={selected ? strokeWidth + 2 : strokeWidth} strokeLinecap="square" />;
          })}
          <text className="studio-plan-wall-label" x={(start.x + end.x) / 2 + (Math.abs(end.x - start.x) < 5 ? 20 : 0)} y={(start.y + end.y) / 2 - strokeWidth / 2 - 8} textAnchor="middle"
            fill={selected ? 'var(--primary)' : 'var(--foreground)'} fontSize="8" pointerEvents="none">
            {selected ? `S${wallIndex + 1} · ` : ''}{studioWallLength(wall).toFixed(2)} m{selected ? ` · ${wallAngle(wall).toFixed(1)}°` : ''}
          </text>
          {selected && <g className="studio-plan-end-label" pointerEvents="none"><text x={start.x + 11} y={start.y + 16}>A</text><text x={end.x + 11} y={end.y + 16}>B</text></g>}
          {selected && tool === 'select' && !perimeter && <>
            <circle cx={start.x} cy={start.y} r="9" fill="var(--background)" stroke="var(--primary)" strokeWidth="2"
              style={{ cursor: 'crosshair' }} onPointerDown={event => startWallPoint(event, wall.id, 'start')} />
            <circle cx={end.x} cy={end.y} r="9" fill="var(--background)" stroke="var(--primary)" strokeWidth="2"
              style={{ cursor: 'crosshair' }} onPointerDown={event => startWallPoint(event, wall.id, 'end')} />
          </>}
        </g>;
      })}

      {(layout.walls ?? []).flatMap(wall => (layout.openings ?? [])
        .filter(opening => opening.wallId === wall.id)
        .map(opening => openingMarker(wall, opening)))}

      {wallPreview && (() => {
        const a = worldToScreen(wallPreview.start);
        const b = worldToScreen(wallPreview.end);
        return <g pointerEvents="none">
          <circle cx={b.x} cy={b.y} r={snapHint === 'Koncový bod' ? 10 : 5} fill="none" stroke="var(--primary)" strokeWidth="2" />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--primary)" strokeWidth="7" strokeDasharray="8 5" />
          <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 10} textAnchor="middle" fill="var(--primary)" fontSize="10">
            {Math.hypot(wallPreview.end.x - wallPreview.start.x, wallPreview.end.z - wallPreview.start.z).toFixed(2)} m · {wallAngle({ ...layout.walls[0], start: wallPreview.start, end: wallPreview.end } as StudioWall).toFixed(1)}°
          </text><text className="studio-plan-wall-label" x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 + 20} textAnchor="middle" fontSize="9">
            ΔX {(wallPreview.end.x - wallPreview.start.x).toFixed(2)} · ΔZ {(wallPreview.end.z - wallPreview.start.z).toFixed(2)} m · {snapHint}
          </text>
        </g>;
      })()}

      {layout.objects.map(object => {
        const size = getStudioObjectFootprint(object);
        const x = LEFT + ((object.x - minX) / roomWidth) * WIDTH;
        const y = TOP + ((object.z - minZ) / roomDepth) * HEIGHT;
        const width = size.width / roomWidth * WIDTH;
        const height = size.depth / roomDepth * HEIGHT;
        const isSelected = object.id === selectedId;
        const label = object.kind === 'custom' ? object.name || 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace';
        return <g key={object.id} role="button" tabIndex={0} aria-label={label} onKeyDown={event => { if (event.key === 'Enter') onSelect(object.id); }} transform={`translate(${x} ${y}) rotate(${-object.rot * 180 / Math.PI})`}
          onPointerDown={event => startObject(event, object.id)} className="studio-plan-object" style={{ cursor: tool === 'select' ? 'grab' : 'crosshair' }}>
          <rect x={-width / 2} y={-height / 2} width={width} height={height} rx="5"
            fill={object.color} fillOpacity={isSelected ? .95 : .72}
            stroke={isSelected ? 'var(--primary)' : 'var(--foreground)'} strokeWidth={isSelected ? 3 : 1.25}
            filter="url(#studio-plan-shadow)" />
          <path className="studio-plan-facing" d={`M 0 0 H ${width / 2 + (isSelected ? 18 : 8)} l -6 -5 m 6 5 l -6 5`} fill="none" stroke="var(--primary)" strokeWidth={isSelected ? 3 : 1.5} pointerEvents="none" />
          <path d={`M ${-width / 2 + 5} ${-height / 2 + 5} h${Math.max(0, width - 10)}`} stroke="var(--foreground)" strokeOpacity=".2" strokeWidth="1" />
          <text x="0" y="14" textAnchor="middle" fill="var(--primary-foreground)" fontSize="10" fontWeight="700" pointerEvents="none">
            {label.length > 18 ? label.slice(0, 17) + '…' : label}
          </text>
        </g>;
      })}
      <text x={LEFT + WIDTH / 2} y={TOP + HEIGHT + 32} textAnchor="middle" fill="var(--muted-foreground)" fontSize="10">X → · Z ↓ · SEVER ↑ (−Z)</text>
      <text x={LEFT + WIDTH - 4} y={VIEW_HEIGHT - 5} textAnchor="end" fill="var(--muted-foreground)" fontSize="9">
        {layout.walls?.length ?? 0} stěn · {layout.openings?.length ?? 0} otvorů · {layout.objects.length} objektů
      </text>
    </svg>
    <p className="studio-control-help studio-plan-help">Tažení: kreslit / přesunout · Esc: výběr · Shift při kreslení: vazba 15° · Q/E: otočit nábytek</p>
  </div>;
}
