import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useChat } from '@ai-sdk/react';
import { Armchair, ArrowUpRight, Check, Cuboid, Hand, Lamp, Leaf, Loader2, Monitor, MousePointer2, Plus, RotateCcw, Send, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StudioCanvas } from './StudioCanvas';
import { ENVIRONMENTS, FURNITURE_LABELS, VARIANTS, type FurnitureId, type RoomEnvironment } from '@/lib/room-layout';
import { constrainObject, createStudioObject, initialStudio, loadStudio, saveStudio, type StudioLayout, type StudioObject } from '@/lib/studio-layout';
import { applyStudioAction, type StudioAction } from '@/lib/studio-commands';
import { ensureSession, type AuthSession } from '@/lib/supabase-rest';

const icons = { desk: Monitor, sofa: Armchair, decor: Leaf, lamp: Lamp };

export function RoomStudio() {
  const [layout, setLayout] = useState<StudioLayout>(() => initialStudio());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'orbit' | 'move'>('orbit');
  const [view, setView] = useState(0);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const sessionRef = useRef<AuthSession | null>(null);
  const appliedToolsRef = useRef<Set<string>>(new Set());
  const currentRef = useRef({ layout, selectedId });
  const sceneContextRef = useRef({ env: layout.env, selectedId, objects: layout.objects });

  currentRef.current = { layout, selectedId };
  sceneContextRef.current = { env: layout.env, selectedId, objects: layout.objects };

  useEffect(() => {
    const stored = loadStudio();
    setLayout(stored);
    setSelectedId(stored.objects[0]?.id ?? null);
  }, []);

  useEffect(() => {
    let active = true;
    void ensureSession().then(session => {
      if (!active) return;
      sessionRef.current = session;
      setSessionReady(true);
    }).catch(() => {
      if (active) setSessionReady(true);
    });
    return () => { active = false; };
  }, []);

  const commit = (next: StudioLayout) => {
    currentRef.current = { ...currentRef.current, layout: next };
    setLayout(next);
    setSaved(saveStudio(next));
  };

  const patch = (id: string, values: Partial<StudioObject>) => {
    commit({
      ...currentRef.current.layout,
      objects: currentRef.current.layout.objects.map(object => {
        if (object.id !== id) return object;
        let next: StudioObject = { ...object, ...values };
        if (object.kind === 'custom' && object.parts) {
          if (values.color) next.parts = (next.parts ?? []).map(part => ({ ...part, color: values.color! }));
          if (values.material) next.parts = (next.parts ?? []).map(part => ({ ...part, material: values.material! }));
        }
        return constrainObject(next);
      }),
    });
  };

  const add = (kind: FurnitureId) => {
    const current = currentRef.current.layout;
    let index = 0;
    while (current.objects.some(object => object.id === kind + '-' + index)) index += 1;
    const object = createStudioObject(kind, index);
    object.x = Math.min(3.2, object.x + current.objects.filter(item => item.kind === kind).length * .35);
    const next = { ...current, objects: [...current.objects, object] };
    commit(next);
    currentRef.current = { layout: next, selectedId: object.id };
    setSelectedId(object.id);
  };

  const applyToolCalls = useCallback((message: UIMessage) => {
    const parts = message.parts as unknown as Array<{ type?: string; toolCallId?: string; input?: StudioAction }>;
    for (const part of parts) {
      if (part.type !== 'tool-studio_action' || !part.toolCallId || !part.input || appliedToolsRef.current.has(part.toolCallId)) continue;
      appliedToolsRef.current.add(part.toolCallId);
      const current = currentRef.current;
      const result = applyStudioAction(current.layout, part.input, current.selectedId);
      if (!result) {
        setNotice('AI vrátila neúplnou akci nebo objekt nebyl nalezen. Zkus pokyn upřesnit.');
        continue;
      }
      currentRef.current = { layout: result.layout, selectedId: result.selectedId };
      setLayout(result.layout);
      setSelectedId(result.selectedId);
      setSaved(saveStudio(result.layout));
      setNotice(result.message);
    }
  }, []);

  const transport = useMemo(() => new DefaultChatTransport<UIMessage>({
    api: '/api/chat',
    prepareSendMessagesRequest: ({ messages }) => {
      const token = sessionRef.current?.access_token;
      return {
        body: { messages, mode: 'studio', studioContext: sceneContextRef.current },
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      };
    },
  }), []);

  const { messages, sendMessage, status } = useChat<UIMessage>({
    transport,
    onError: error => setNotice(error.message || 'AI se nepodařilo kontaktovat.'),
    onFinish: ({ message }) => applyToolCalls(message),
  });
  const busy = status === 'submitted' || status === 'streaming';
  const selected = layout.objects.find(object => object.id === selectedId);

  function submitMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = input.trim();
    if (!value || busy || !sessionReady || !sessionRef.current) {
      if (sessionReady && !sessionRef.current) setNotice('Pro AI chat se nejprve přihlas ke svému účtu JARVIS.');
      return;
    }
    setNotice('');
    setInput('');
    void sendMessage({ text: value });
  }

  return <main className="room-studio">
    <header className="studio-header">
      <div className="studio-brand"><Cuboid /><div><h1>ROOM AI <span>STUDIO</span></h1><small>AI INTERIOR WORKSPACE</small></div></div>
      <div className="studio-document">Můj pokoj <span> / </span> Návrh 01</div>
      <span className="studio-save"><Check size={14} />{saved ? 'Uloženo v prohlížeči' : 'Uložení se nepodařilo'}</span>
    </header>

    <div className="studio-workspace">
      <aside className="studio-library">
        <div className="studio-section-title">Knihovna <span>04</span></div>
        <div className="studio-library-items">
          {(Object.keys(icons) as FurnitureId[]).map(kind => {
            const Icon = icons[kind];
            return <Button className="studio-library-item" variant="ghost" key={kind} onClick={() => add(kind)}>
              <Icon /><span>{FURNITURE_LABELS[kind]}</span><Plus size={14} />
            </Button>;
          })}
        </div>
        <div className="studio-section-title">Objekty <span>{String(layout.objects.length).padStart(2, '0')}</span></div>
        <div className="studio-object-list">
          {layout.objects.map((object, index) => {
            const Icon = object.kind === 'custom' ? Cuboid : icons[object.kind];
            const label = object.kind === 'custom' ? object.name || 'Vlastní model' : FURNITURE_LABELS[object.kind];
            return <Button variant="ghost" className={selectedId === object.id ? 'studio-object active' : 'studio-object'} key={object.id} onClick={() => setSelectedId(object.id)}>
              <Icon /><span>{label} {index + 1}</span>
            </Button>;
          })}
        </div>
        <label className="studio-environment">Prostředí
          <select value={layout.env} onChange={event => commit({ ...layout, env: event.target.value as RoomEnvironment })}>
            {Object.entries(ENVIRONMENTS).map(([id, environment]) => <option key={id} value={id}>{environment.label}</option>)}
          </select>
        </label>
      </aside>

      <section className="studio-viewport">
        <StudioCanvas layout={layout} selectedId={selectedId} onSelect={setSelectedId} onMove={(id, x, z) => patch(id, { x, z })} mode={mode} view={view} />
        <div className="studio-toolbar">
          <Button variant={mode === 'orbit' ? 'secondary' : 'ghost'} size="icon" title="Výběr a kamera" aria-label="Výběr a kamera" onClick={() => setMode('orbit')}><MousePointer2 /></Button>
          <Button variant={mode === 'move' ? 'secondary' : 'ghost'} size="icon" title="Posouvat nábytek" aria-label="Posouvat nábytek" onClick={() => setMode('move')}><Hand /></Button>
          <span />
          <Button variant="ghost" size="icon" aria-label="Výchozí kamera" title="Výchozí kamera" onClick={() => setView(value => value + 1)}><RotateCcw /></Button>
        </div>
        <div className="studio-view-label"><span /> PERSPEKTIVA <small>01</small></div>
        <div className="studio-scale">1 m <i /></div>
      </section>

      <aside className="studio-properties">
        <div className="studio-section-title">Vlastnosti <Cuboid size={15} /></div>
        {selected ? <>
          <div className="studio-selected-title"><span>{selected.kind === 'custom' ? selected.name || 'Vlastní model' : FURNITURE_LABELS[selected.kind]}</span>
            <Button variant="ghost" size="icon" aria-label="Odstranit objekt" title="Odstranit objekt" onClick={() => {
              const next = { ...layout, objects: layout.objects.filter(object => object.id !== selected.id) };
              commit(next);
              const nextId = next.objects[0]?.id ?? null;
              currentRef.current = { layout: next, selectedId: nextId };
              setSelectedId(nextId);
            }}><Trash2 /></Button>
          </div>
          <div className="studio-property-group"><h2>Transformace</h2><div className="studio-fields">
            {(['x', 'z', 'rot'] as const).map(key => <label key={key}>{key === 'rot' ? 'Rotace °' : 'Poloha ' + key.toUpperCase() + ' · m'}
              <input type="number" step={key === 'rot' ? 5 : .1} value={Number((key === 'rot' ? selected.rot * 180 / Math.PI : selected[key]).toFixed(2))}
                onChange={event => { const number = event.target.valueAsNumber; if (Number.isFinite(number)) patch(selected.id, { [key]: key === 'rot' ? number * Math.PI / 180 : number }); }} />
            </label>)}
          </div></div>
          <div className="studio-property-group"><h2>Rozměry · násobek</h2><div className="studio-fields">
            {(['width', 'height', 'depth'] as const).map((key, index) => <label key={key}>{['Šířka', 'Výška', 'Hloubka'][index]}
              <input type="number" min="0.2" max="3" step="0.1" value={selected[key]} onChange={event => { const number = event.target.valueAsNumber; if (Number.isFinite(number)) patch(selected.id, { [key]: number }); }} />
            </label>)}
          </div></div>
          <div className="studio-property-group"><h2>Vzhled</h2>
            {selected.kind === 'custom'
              ? <div className="studio-custom-model-note">Vlastní 3D model · {selected.parts?.length ?? 0} geometrických dílů</div>
              : <label>Varianta<select value={selected.variant} onChange={event => patch(selected.id, { variant: event.target.value })}>
                  {VARIANTS[selected.kind].map(variant => <option key={variant.value} value={variant.value}>{variant.label}</option>)}
                </select></label>}
            <label>Materiál<select value={selected.material} onChange={event => patch(selected.id, { material: event.target.value as StudioObject['material'] })}>
              <option value="standard">Výchozí</option><option value="wood">Dřevo</option><option value="metal">Kov</option><option value="glass">Sklo</option>
            </select></label>
            <label className="studio-color">Barva<input type="color" value={selected.color} onChange={event => patch(selected.id, { color: event.target.value })} /><span>{selected.color.toUpperCase()}</span></label>
          </div>
        </> : <div className="studio-empty"><MousePointer2 /><p>Žádný vybraný objekt</p></div>}
      </aside>
    </div>

    <footer className="studio-chat">
      <div className="studio-chat-heading"><ArrowUpRight size={18} /><strong>ROOM AI ARCHITEKT</strong><span>CHAT PROPOJENÝ S 3D SCÉNOU</span>{busy && <Loader2 className="studio-chat-spinner" size={15} />}</div>
      <div className="studio-chat-log" role="log" aria-live="polite">
        {messages.length === 0 && <div className="studio-chat-welcome">Popiš, jak má tvůj pokoj vypadat. AI může upravovat scénu a vytvářet vlastní 3D nábytek z geometrických dílů – například židle, stolky, postele nebo skříně.</div>}
        {messages.slice(-8).map(message => <div key={message.id} className={'studio-chat-message ' + (message.role === 'user' ? 'user' : 'assistant')}>
          <span>{message.role === 'user' ? 'TY' : 'ROOM AI'}</span>
          {message.parts.map((part, index) => part.type === 'text' ? <p key={index}>{part.text}</p> : null)}
        </div>)}
      </div>
      <form className="studio-chat-form" onSubmit={submitMessage}>
        <input value={input} onChange={event => setInput(event.target.value)} placeholder="Například: vytvoř béžovou sedačku a umísti ji proti televizi…" aria-label="Zpráva pro ROOM AI" />
        <Button type="submit" disabled={!input.trim() || busy || !sessionReady || !sessionRef.current} aria-label="Odeslat pokyn"><Send /> Odeslat</Button>
      </form>
      <div className="studio-chat-status" role="status">{notice || (!sessionReady ? 'Připravuji bezpečné přihlášení…' : sessionRef.current ? 'AI může přímo upravovat objekty ve scéně.' : 'Pro AI chat se přihlas ke svému účtu JARVIS.')}<span>{layout.objects.length} objektů v místnosti</span></div>
    </footer>
  </main>;
}
