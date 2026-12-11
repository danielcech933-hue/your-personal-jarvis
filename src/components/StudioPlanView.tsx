import { useRef } from 'react';
import { type StudioLayout, type StudioObject } from '@/lib/studio-layout';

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
const MIN_X = -3.2;
const MAX_X = 3.2;
const MIN_Z = -1.3;
const MAX_Z = 1.2;

function footprint(object: StudioObject) {
  const baseWidth = object.kind === 'desk' ? 1.7 : object.kind === 'sofa' ? 1.8 : object.kind === 'custom' ? .95 : .85;
  const baseDepth = object.kind === 'sofa' ? .9 : object.kind === 'desk' ? .72 : object.kind === 'custom' ? .78 : .72;
  return { width: baseWidth * object.width, depth: baseDepth * object.depth };
}

export function StudioPlanView({ layout, selectedId, onSelect, onMove, onMoveStart, onMoveEnd, snapToGrid = true }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragging = useRef<string | null>(null);
  const dragOffset = useRef({ x: 0, z: 0 });
  const dragStarted = useRef(false);
  const pointToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width * VIEW_WIDTH;
    const py = (clientY - rect.top) / rect.height * VIEW_HEIGHT;
    const x = MIN_X + ((px - LEFT) / WIDTH) * (MAX_X - MIN_X);
    const z = MIN_Z + ((py - TOP) / HEIGHT) * (MAX_Z - MIN_Z);
    return {
      x: Math.max(MIN_X, Math.min(MAX_X, x)),
      z: Math.max(MIN_Z, Math.min(MAX_Z, z)),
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
    <div className="studio-plan-meta"><span>PŮDORYS MÍSTNOSTI</span><strong>6,4 × 2,5 m</strong><span>Uchop a přetáhni objekt pro změnu polohy</span></div>
    <svg ref={svgRef} className="studio-plan-svg" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} role="img" aria-label="Půdorys místnosti s rozmístěným nábytkem"
      onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
      <defs>
        <pattern id="studio-plan-grid" width="43.75" height="43.6" patternUnits="userSpaceOnUse"><path d="M 43.75 0 L 0 0 0 43.6" fill="none" stroke="#45514c" strokeWidth="1" opacity=".55"/></pattern>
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
        return <g key={'x-' + index}><path d={`M ${x} ${TOP - 5} v5`} stroke="#91dcb9"/><text x={x} y={TOP + HEIGHT + 18} textAnchor="middle" fill="#87938d" fontSize="9">{(-3.2 + index * 1.0667).toFixed(1)}</text></g>;
      })}
      <text x="14" y={TOP + HEIGHT / 2} transform={`rotate(-90 14 ${TOP + HEIGHT / 2})`} fill="#87938d" fontSize="9" textAnchor="middle">Z · metry</text>
      {layout.objects.map(object => {
        const size = footprint(object);
        const x = LEFT + ((object.x - MIN_X) / (MAX_X - MIN_X)) * WIDTH;
        const y = TOP + ((object.z - MIN_Z) / (MAX_Z - MIN_Z)) * HEIGHT;
        const width = size.width / (MAX_X - MIN_X) * WIDTH;
        const height = size.depth / (MAX_Z - MIN_Z) * HEIGHT;
        const isSelected = object.id === selectedId;
        const label = object.kind === 'custom' ? object.name || 'Vlastní model' : object.kind === 'desk' ? 'Stůl' : object.kind === 'sofa' ? 'Sezení' : object.kind === 'lamp' ? 'Světlo' : 'Dekorace';
        return <g key={object.id} transform={`translate(${x} ${y}) rotate(${-object.rot * 180 / Math.PI})`} onPointerDown={event => start(event, object.id)} className="studio-plan-object" style={{ cursor: 'grab' }}>
          <rect x={-width / 2} y={-height / 2} width={width} height={height} rx="5" fill={object.color} fillOpacity={isSelected ? .95 : .72}
            stroke={isSelected ? '#91dcb9' : '#c4cec7'} strokeWidth={isSelected ? 3 : 1.25} filter="url(#studio-plan-shadow)"/>
          <path d={`M ${-width / 2 + 5} ${-height / 2 + 5} h${Math.max(0, width - 10)}`} stroke="#ffffff" strokeOpacity=".2" strokeWidth="1"/>
          <text x="0" y="3" textAnchor="middle" fill="#101819" fontSize="10" fontWeight="700" pointerEvents="none">{label.length > 18 ? label.slice(0, 17) + '…' : label}</text>
        </g>;
      })}
      <text x={LEFT + WIDTH - 4} y={VIEW_HEIGHT - 5} textAnchor="end" fill="#87938d" fontSize="9">{layout.objects.length} objektů · m 1:1</text>
    </svg>
  </div>;
}
