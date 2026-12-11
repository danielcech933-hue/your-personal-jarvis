import { useRef } from 'react';
import { getStudioObjectFootprint, type StudioLayout } from '@/lib/studio-layout';

type Props = {
  layout: StudioLayout;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, x: number, z: number) => void;
  onMoveStart?: () => void;
  onMoveEnd?: () => void;
  snapToGrid?: boolean;
};

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 300;
const LEFT = 40;
const TOP = 34;
const WIDTH = 560;
const HEIGHT = 218;

export function StudioPlanView({ layout, selectedId, onSelect, onMove, onMoveStart, onMoveEnd, snapToGrid = true }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<string | null>(null);
  const dragOffset = useRef({ x: 0, z: 0 });
  const dragStarted = useRef(false);
  const roomWidth = layout.roomWidth ?? 6.4;
  const roomDepth = layout.roomDepth ?? 2.5;
  const minX = -roomWidth / 2;
  const maxX = roomWidth / 2;
  const minZ = -roomDepth / 2;
  const maxZ = roomDepth / 2;
  const patternWidth = WIDTH / Math.max(1, Math.round(roomWidth * 2));
  const patternHeight = HEIGHT / Math.max(1, Math.round(roomDepth * 2));
  const pointToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width * VIEW_WIDTH;
    const py = (clientY - rect.top) / rect.height * VIEW_HEIGHT;
    const x = minX + ((px - LEFT) / WIDTH) * (maxX - minX);
    const z = minZ + ((py - TOP) / HEIGHT) * (maxZ - minZ);
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      z: Math.max(minZ, Math.min(maxZ, z)),
    };
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    const id = dragging.current;
    if (!id) return;
    const point = pointToWorld(event.clientX, event.clientY);
    if (point) {
      let x = point.x - dragOffset.current.x;
      let z = point.z - dragOffset.current.z;
      if (snapToGrid) { x = Math.round(x * 10) / 10; z = Math.round(z * 10) / 10; }
      if (!dragStarted.current) { onMoveStart?.(); dragStarted.current = true; }
      onMove(id, x, z);
    }
  };
  const start = (event: React.PointerEvent<SVGGElement>, id: string) => {
    event.stopPropagation();
    event.preventDefault();
    dragging.current = id;
    svgRef.current?.setPointerCapture(event.pointerId);
    onSelect(id);
    const point = pointToWorld(event.clientX, event.clientY);
    const object = layout.objects.find(item => item.id === id);
    if (point && object) dragOffset.current = { x: point.x - object.x, z: point.z - object.z };
  };
  const finish = () => {
    if (dragStarted.current) onMoveEnd?.();
    dragStarted.current = false;
    dragging.current = null;
  };

  return <div className="studio-plan-wrap">
    <div className="studio-plan-meta"><span>PŮDORYS MÍSTNOSTI</span><strong>{roomWidth.toFixed(1).replace('.', ',')} × {roomDepth.toFixed(1).replace('.', ',')} m</strong><span>Uchop a přetáhni objekt pro změnu polohy</span></div>
    <svg ref={svgRef} className="studio-plan-svg" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} role="img" aria-label="Půdorys místnosti s rozmístěným nábytkem"
      onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
      <defs>
        <pattern id="studio-plan-grid" width={patternWidth} height={patternHeight} patternUnits="userSpaceOnUse"><path d={`M ${patternWidth} 0 L 0 0 0 ${patternHeight}`} fill="none" stroke="#45514c" strokeWidth="1" opacity=".55"/></pattern>
        <filter id="studio-plan-shadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000" floodOpacity=".35"/></filter>
      </defs>
      <rect x="0" y="0" width={VIEW_WIDTH} height={VIEW_HEIGHT} rx="10" fill="#171c20"/>
      <rect x={LEFT} y={TOP} width={WIDTH} height={HEIGHT} rx="2" fill="#222a2b" stroke="#a9b5ad" strokeWidth="4"/>
      <rect x={LEFT} y={TOP} width={WIDTH} height={HEIGHT} fill="url(#studio-plan-grid)"/>
      <path d={`M ${LEFT + WIDTH * .33} ${TOP} v10 M ${LEFT + WIDTH * .66} ${TOP} v10`} stroke="#d6e0d9" strokeWidth="2" opacity=".55"/>
      <path d={`M ${LEFT + WIDTH * .43} ${TOP + HEIGHT} v-10`} stroke="#d6e0d9" strokeWidth="2" opacity=".4"/>
      <text x={LEFT} y="20" fill="#8f9b95" fontSize="10">ZADNÍ STĚNA</text>
      {Array.from({ length: 7 }, (_, index) => {
        const x = LEFT + (index / 6) * WIDTH;
        return <g key={'x-' + index}><path d={`M ${x} ${TOP - 5} v5`} stroke="#91dcb9"/><text x={x} y={TOP + HEIGHT + 18} textAnchor="middle" fill="#87938d" fontSize="9">{(minX + index * roomWidth / 6).toFixed(1)}</text></g>;
      })}
      <text x="14" y={TOP + HEIGHT / 2} transform={`rotate(-90 14 ${TOP + HEIGHT / 2})`} fill="#87938d" fontSize="9" textAnchor="middle">Z · metry</text>
      {layout.objects.map(object => {
        const size = getStudioObjectFootprint(object);
        const x = LEFT + ((object.x - minX) / (maxX - minX)) * WIDTH;
        const y = TOP + ((object.z - minZ) / (maxZ - minZ)) * HEIGHT;
        const width = size.width / (maxX - minX) * WIDTH;
        const height = size.depth / (maxZ - minZ) * HEIGHT;
        const isSelected = object.id === selectedId;
        const label = object.kind === 'custom' ? object.name || 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace';
        return <g key={object.id} transform={`translate(${x} ${y}) rotate(${-object.rot * 180 / Math.PI})`} onPointerDown={event => start(event, object.id)} className="studio-plan-object" style={{ cursor: 'grab' }}>
          <rect x={-width / 2} y={-height / 2} width={width} height={height} rx="5" fill={object.color} fillOpacity={isSelected ? .95 : .72}
            stroke={isSelected ? '#91dcb9' : '#c4cec7'} strokeWidth={isSelected ? 3 : 1.25} filter="url(#studio-plan-shadow)"/>
          <path d={`M ${-width / 2 + 5} ${-height / 2 + 5} h${Math.max(0, width - 10)}`} stroke="#ffffff" strokeOpacity=".2" strokeWidth="1"/>
          <text x="0" y="3" textAnchor="middle" fill="#101819" fontSize="10" fontWeight="700" pointerEvents="none">{label.length > 18 ? label.slice(0, 17) + '…' : label}</text>
        </g>;
      })}
      <text x={LEFT + WIDTH - 4} y={VIEW_HEIGHT - 5} textAnchor="end" fill="#87938d" fontSize="9">{layout.objects.length} objektů · souřadnice v metrech</text>
    </svg>
  </div>;
}
