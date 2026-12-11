import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { studioWallLength, type StudioWall } from '@/lib/studio-architecture';
import { isPerimeterWall, normalizeDegrees, snapDegrees, transformWall, wallAngle, wallCenter } from '@/lib/studio-spatial';

export function DirectionDial({ angle, furniture = false }: { angle: number; furniture?: boolean }) {
  return <svg className="studio-direction-dial" viewBox="0 0 120 120" role="img" aria-label={`Směr ${angle.toFixed(1)} stupňů`}>
    <circle cx="60" cy="60" r="37" /><path d="M 60 18 V 27 M 60 93 V 102 M 18 60 H 27 M 93 60 H 102" />
    <text x="60" y="12" textAnchor="middle">Sever −Z</text><text x="107" y="64">+X</text><text x="60" y="115" textAnchor="middle">+Z</text>
    <g transform={`rotate(${furniture ? -angle : angle} 60 60)`}><path className="studio-direction-arrow" d="M 30 60 H 89 M 80 53 L 90 60 L 80 67" /><text x="25" y="54">A</text><text x="89" y="49">B</text></g>
  </svg>;
}

export function StudioRotationControl({ angle, step, onStep, onChange }: { angle: number; step: number; onStep: (step: number) => void; onChange: (angle: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const finish = () => { const value = pending.current; pending.current = null; if (value !== null) onChange(snapDegrees(value, step)); setDraft(null); };
  const shown = draft ?? angle;
  return <div className="studio-property-group"><h2>Rotace a směr</h2>
    <DirectionDial angle={shown} furniture />
    <label>Úhel nábytku · °<input aria-label="Úhel nábytku" type="number" step={step || 1} min="0" max="359" value={Number(angle.toFixed(2))} onChange={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) onChange(snapDegrees(e.currentTarget.valueAsNumber, step)); }} /></label>
    <label>Otočení<input aria-label="Otočení nábytku" type="range" min="0" max="359" step={step || 1} value={shown} onChange={e => { pending.current = e.currentTarget.valueAsNumber; setDraft(pending.current); }} onPointerUp={finish} onPointerCancel={finish} onKeyUp={finish} onBlur={finish} /></label>
    <label>Přichytávání rotace<select value={step} onChange={e => onStep(Number(e.currentTarget.value))}><option value="15">15°</option><option value="5">5°</option><option value="0">Bez přichycení</option></select></label>
    <div className="studio-angle-actions">{[-90,-45,-15,15,45,90,180].map(delta => <Button key={delta} variant="outline" size="sm" title={`Otočit nábytek o ${delta}°`} onClick={() => onChange(normalizeDegrees(angle + delta))}>{delta > 0 ? '+' : '−'}{Math.abs(delta)}°</Button>)}<Button variant="outline" size="sm" onClick={() => onChange(0)}>Reset 0°</Button></div>
    <p className="studio-control-help">Q/E ±15° · Shift ±45° · Alt ±90°. Kladná rotace: +X směrem k −Z.</p>
  </div>;
}

export function StudioWallInspector({ wall, onChange }: { wall: StudioWall; onChange: (values: Partial<StudioWall>) => void }) {
  const locked = isPerimeterWall(wall.id);
  const angle = wallAngle(wall), center = wallCenter(wall);
  const transform = (values: Parameters<typeof transformWall>[1]) => { const next = transformWall(wall, values); onChange({ start: next.start, end: next.end }); };
  const numberField = (label: string, value: number, change: (n: number) => void, disabled = false, min?: number, max?: number) => <label>{label}<input aria-label={label} type="number" step="0.01" {...(min === undefined ? {} : { min })} {...(max === undefined ? {} : { max })} disabled={disabled} value={Number(value.toFixed(3))} onChange={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) change(e.currentTarget.valueAsNumber); }} /></label>;
  return <>
    <div className="studio-property-group"><h2>Rozměry</h2><div className="studio-fields">
      {numberField('Délka · m', studioWallLength(wall), length => transform({ length }), locked, .4, 20)}
      {numberField('Výška · m', wall.height, height => onChange({ height }), false, 2, 4)}
      {numberField('Tloušťka · m', wall.thickness, thickness => onChange({ thickness }), false, .06, .4)}
    </div></div>
    <div className="studio-property-group"><h2>Směr a zarovnání</h2><DirectionDial angle={angle} />
      {numberField('Úhel stěny · °', angle, value => transform({ angle: normalizeDegrees(value) }), locked, 0, 359)}
      <p className="studio-control-help">0° → vpravo (+X), 90° ↓ dolů (+Z), 180° ← vlevo (−X), 270° ↑ sever (−Z). Směr od A k B.</p>
      {locked ? <p className="studio-wall-note">Směr, délku a polohu obvodu řídí rozměry místnosti v levém panelu. Rohy zůstávají spojené.</p> : <div className="studio-angle-actions">
        <Button variant="outline" size="sm" onClick={() => transform({ angle: snapDegrees(angle, 180) })}>Vodorovně</Button>
        <Button variant="outline" size="sm" onClick={() => transform({ angle: normalizeDegrees(Math.round((angle - 90) / 180) * 180 + 90) })}>Svisle</Button>
        {[-90,-45,-15,15,45,90].map(delta => <Button key={delta} variant="outline" size="sm" title={`Otočit stěnu o ${delta}°`} onClick={() => transform({ angle: angle + delta })}>{delta > 0 ? '+' : '−'}{Math.abs(delta)}°</Button>)}
      </div>}
    </div>
    <div className="studio-property-group"><h2>Umístění</h2><div className="studio-fields">
      {numberField('Střed X · m', center.x, x => transform({ center: { ...center, x } }), locked)}
      {numberField('Střed Z · m', center.z, z => transform({ center: { ...center, z } }), locked)}
    </div><details className="studio-exact-coordinates"><summary>Přesné souřadnice A/B</summary><div className="studio-fields">{(['start','end'] as const).flatMap((endpoint, i) => (['x','z'] as const).map(axis => <div key={endpoint + axis}>{numberField(`${i === 0 ? 'A' : 'B'} ${axis.toUpperCase()} · m`, wall[endpoint][axis], n => onChange({ [endpoint]: { ...wall[endpoint], [axis]: n } }), locked)}</div>))}</div></details></div>
    <div className="studio-property-group"><h2>Materiál</h2><label>Typ povrchu<select value={wall.material} onChange={e => onChange({ material: e.currentTarget.value as StudioWall['material'] })}><option value="plaster">Omítka</option><option value="brick">Cihla</option><option value="concrete">Beton</option><option value="wood">Dřevo</option><option value="glass">Sklo</option></select></label><label className="studio-color">Barva<input type="color" value={wall.color} onChange={e => onChange({ color: e.currentTarget.value })} /><span>{wall.color.toUpperCase()}</span></label></div>
  </>;
}
