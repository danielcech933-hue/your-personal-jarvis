import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { useChat } from '@ai-sdk/react';
import { Armchair, ArrowUpRight, Archive, Check, Copy, Cuboid, Download, FileUp, Grid3X3, Hand, Lamp, Leaf, Loader2, Monitor, MousePointer2, Plus, Redo2, RotateCcw, Send, Trash2, Undo2, Upload, FolderPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StudioCanvas } from './StudioCanvas';
import { ENVIRONMENTS, FURNITURE_LABELS, VARIANTS, type FurnitureId, type RoomEnvironment } from '@/lib/room-layout';
import { constrainObject, createStudioObject, initialStudio, loadStudio, parseStudioLayout, saveStudio, type StudioLayout, type StudioObject } from '@/lib/studio-layout';
import { applyStudioAction, type StudioAction } from '@/lib/studio-commands';
import { deletePrivateStudioAsset, deletePrivateStudioProject, ensureSession, listPrivateStudioProjects, loadPrivateStudioAsset, loadPrivateStudioProject, savePrivateStudioProject, uploadPrivateStudioAsset, type AuthSession, type StudioProjectSummary } from '@/lib/supabase-rest';
import { STUDIO_CATALOG, createCatalogObject, type StudioCatalogId, type StudioCatalogEntry } from '@/lib/studio-catalog';
import { StudioPlanView, type StudioPlanTool } from './StudioPlanView';
import { addStudioOpeningAtPoint, createStudioWall, resizeStudioPerimeterWalls, type StudioOpening, type StudioWall, type StudioPoint } from '@/lib/studio-architecture';
import { buildStudioInventoryCsv, buildStudioPlanSvg } from '@/lib/studio-export';
import { decodeStudioZip, encodeStudioZip } from '@/lib/studio-archive';
import { encodeStudioRenderPackZip } from '@/lib/studio-render-pack';
import { createStudioTemplate, STUDIO_TEMPLATES, type StudioTemplateId } from '@/lib/studio-templates';

async function validateStudioGlb(buffer: ArrayBuffer) {
  if (buffer.byteLength < 12 || buffer.byteLength > 10 * 1024 * 1024) {
    throw new Error('Každý GLB model musí mít velikost do 10 MB.');
  }
  const header = new DataView(buffer);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== buffer.byteLength) {
    throw new Error('Soubor není platný binární glTF 2.0 (.glb).');
  }
  const T = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(buffer.slice(0), '');
  try {
    let meshCount = 0;
    let vertexCount = 0;
    gltf.scene.traverse(node => {
      if ((node as typeof node & { isMesh?: boolean }).isMesh) {
        meshCount += 1;
        const geometry = (node as typeof node & { geometry?: { attributes?: { position?: { count: number } } } }).geometry;
        vertexCount += geometry?.attributes?.position?.count ?? 0;
      }
    });
    const bounds = new T.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new T.Vector3());
    if (meshCount < 1 || meshCount > 300 || vertexCount > 1_500_000 || bounds.isEmpty()
      || ![size.x, size.y, size.z].every(value => Number.isFinite(value) && value >= 0)
      || !Number.isFinite(Math.max(size.x, size.y, size.z)) || Math.max(size.x, size.y, size.z) > 10_000) {
      throw new Error('Model překračuje bezpečné limity geometrie nebo neobsahuje platný 3D mesh.');
    }
  } finally {
    gltf.scene.traverse(node => {
      const mesh = node as typeof node & { geometry?: { dispose?: () => void }; material?: { dispose?: () => void } | Array<{ dispose?: () => void }> };
      mesh.geometry?.dispose?.();
      if (Array.isArray(mesh.material)) mesh.material.forEach(material => material.dispose?.());
      else mesh.material?.dispose?.();
    });
  }
}

const icons = { desk: Monitor, sofa: Armchair, decor: Leaf, lamp: Lamp };

export function RoomStudio() {
  const [layout, setLayout] = useState<StudioLayout>(() => initialStudio());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'orbit' | 'move'>('orbit');
  const [view, setView] = useState(0);
  const [displayMode, setDisplayMode] = useState<'3d' | '2d'>('3d');
  const [planTool, setPlanTool] = useState<StudioPlanTool>('select');
  const [showAllWalls, setShowAllWalls] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [projectName, setProjectName] = useState('Můj pokoj');
  const [templateId, setTemplateId] = useState<StudioTemplateId>('living-room');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState<StudioCatalogEntry['category'] | 'all'>('all');
  const [historyVersion, setHistoryVersion] = useState(0);
  const historyRef = useRef<StudioLayout[]>([]);
  const redoRef = useRef<StudioLayout[]>([]);
  const importInputRef = useRef<HTMLInputElement>(null);
  const renderCaptureRef = useRef<(() => void) | null>(null);
  const exportRenderPackRef = useRef<(() => Promise<Uint8Array>) | null>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState('');
  const [renderExporting, setRenderExporting] = useState(false);
  const [saved, setSaved] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<'checking' | 'saving' | 'saved' | 'local' | 'error'>('checking');
  const [cloudProjects, setCloudProjects] = useState<StudioProjectSummary[]>([]);
  const [cloudProjectId, setCloudProjectId] = useState('main');
  const [projectBusy, setProjectBusy] = useState(false);
  const cloudSaveVersionRef = useRef(0);
  const sessionRef = useRef<AuthSession | null>(null);
  const appliedToolsRef = useRef<Set<string>>(new Set());
  const currentRef = useRef({ layout, selectedId });
  const sceneContextRef = useRef({ env: layout.env, roomWidth: layout.roomWidth ?? 6.4, roomDepth: layout.roomDepth ?? 2.5, floorMaterial: layout.floorMaterial ?? 'oak', floorColor: layout.floorColor ?? '#9b8064', selectedId, objects: layout.objects, walls: layout.walls, openings: layout.openings });

  currentRef.current = { layout, selectedId };
  sceneContextRef.current = { env: layout.env, roomWidth: layout.roomWidth ?? 6.4, roomDepth: layout.roomDepth ?? 2.5, floorMaterial: layout.floorMaterial ?? 'oak', floorColor: layout.floorColor ?? '#9b8064', selectedId, objects: layout.objects, walls: layout.walls, openings: layout.openings };

  useEffect(() => {
    let active = true;
    void (async () => {
      const local = loadStudio();
      let startingLayout = local;
      let startingSelection = local.objects[0]?.id ?? null;
      let nextCloudStatus: typeof cloudStatus = 'local';
      let startingProjectId = 'main';
      let startingProjects: StudioProjectSummary[] = [];
      try {
        const session = await ensureSession();
        if (!active) return;
        sessionRef.current = session;
        if (session) {
          try {
            startingProjects = await listPrivateStudioProjects(session);
            if (!active) return;
            if (startingProjects.length === 0) {
              await savePrivateStudioProject(session, 'main', {
                projectName: local.projectName ?? 'Můj pokoj',
                scene: local,
              });
              startingProjects = [{
                client_project_id: 'main',
                project_name: local.projectName ?? 'Můj pokoj',
                updated_at: new Date().toISOString(),
              }];
            }
            const preferred = startingProjects.find(project => project.client_project_id === 'main') ?? startingProjects[0]!;
            startingProjectId = preferred.client_project_id;
            const remote = await loadPrivateStudioProject(session, startingProjectId);
            if (!active) return;
            if (remote) {
              const parsed = parseStudioLayout(remote.scene, session.user.id);
              if (!parsed) throw new Error('Cloudový návrh obsahuje neplatná data.');
              startingLayout = { ...parsed, projectName: remote.project_name };
              startingSelection = startingLayout.objects[0]?.id ?? null;
            }
            nextCloudStatus = 'saved';
          } catch {
            nextCloudStatus = 'error';
          }
        }
      } catch {
        nextCloudStatus = 'local';
      }
      if (!active) return;
      currentRef.current = { layout: startingLayout, selectedId: startingSelection };
      setLayout(startingLayout);
      setProjectName(startingLayout.projectName ?? 'Můj pokoj');
      setSelectedId(startingSelection);
      setCloudProjectId(startingProjectId);
      setCloudProjects(startingProjects);
      setSaved(saveStudio(startingLayout));
      setCloudStatus(nextCloudStatus);
      setSessionReady(true);
      setCloudReady(true);
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const session = sessionRef.current;
    if (!cloudReady || !session) return;
    const version = ++cloudSaveVersionRef.current;
    const snapshot = layout;
    const projectId = cloudProjectId;
    const timeout = window.setTimeout(() => {
      if (version !== cloudSaveVersionRef.current) return;
      setCloudStatus('saving');
      void savePrivateStudioProject(session, projectId, {
        projectName: snapshot.projectName ?? projectName,
        scene: snapshot,
      }).then(() => {
        if (version === cloudSaveVersionRef.current) {
          setCloudStatus('saved');
          setCloudProjects(projects => projects.map(project => project.client_project_id === projectId
            ? { ...project, project_name: snapshot.projectName ?? projectName, updated_at: new Date().toISOString() }
            : project));
        }
      }).catch(() => {
        if (version === cloudSaveVersionRef.current) setCloudStatus('error');
      });
    }, 700);
    return () => window.clearTimeout(timeout);
  }, [layout, cloudReady, cloudProjectId]);

  const selectCloudProject = async (projectId: string) => {
    const session = sessionRef.current;
    if (!session || projectId === cloudProjectId || projectBusy) return;
    setProjectBusy(true);
    setCloudReady(false);
    ++cloudSaveVersionRef.current;
    try {
      const remote = await loadPrivateStudioProject(session, projectId);
      if (!remote) throw new Error('Projekt v cloudu nebyl nalezen.');
      const parsed = parseStudioLayout(remote.scene, session.user.id);
      if (!parsed) throw new Error('Projekt obsahuje neplatná data.');
      const next = { ...parsed, projectName: remote.project_name };
      const nextSelected = next.objects[0]?.id ?? null;
      historyRef.current = [];
      redoRef.current = [];
      currentRef.current = { layout: next, selectedId: nextSelected };
      setLayout(next);
      setProjectName(next.projectName ?? 'Můj pokoj');
      setSelectedId(nextSelected);
      setCloudProjectId(projectId);
      setSaved(saveStudio(next));
      setCloudStatus('saved');
      setCloudReady(true);
      setNotice('Načetl se vybraný projekt.');
    } catch (error) {
      setCloudStatus('error');
      setCloudReady(true);
      setNotice(error instanceof Error ? error.message : 'Projekt se nepodařilo načíst.');
    } finally {
      setProjectBusy(false);
    }
  };

  const createCloudProject = async () => {
    const session = sessionRef.current;
    if (!session || projectBusy) return;
    setProjectBusy(true);
    setCloudReady(false);
    ++cloudSaveVersionRef.current;
    try {
      const id = 'project-' + crypto.randomUUID();
      const next: StudioLayout = { ...initialStudio(), projectName: 'Nový projekt' };
      await savePrivateStudioProject(session, id, { projectName: 'Nový projekt', scene: next });
      const summary: StudioProjectSummary = {
        client_project_id: id,
        project_name: 'Nový projekt',
        updated_at: new Date().toISOString(),
      };
      historyRef.current = [];
      redoRef.current = [];
      currentRef.current = { layout: next, selectedId: next.objects[0]?.id ?? null };
      setLayout(next);
      setProjectName('Nový projekt');
      setSelectedId(next.objects[0]?.id ?? null);
      setCloudProjectId(id);
      setCloudProjects(projects => [summary, ...projects]);
      setSaved(saveStudio(next));
      setCloudStatus('saved');
      setCloudReady(true);
      setNotice('Nový cloudový projekt byl vytvořen.');
    } catch (error) {
      setCloudStatus('error');
      setCloudReady(true);
      setNotice(error instanceof Error ? error.message : 'Nový projekt se nepodařilo vytvořit.');
    } finally {
      setProjectBusy(false);
    }
  };

  const removeCloudProject = async () => {
    const session = sessionRef.current;
    if (!session || projectBusy || cloudProjects.length <= 1) return;
    const confirmed = window.confirm('Opravdu chceš odstranit tento projekt z cloudu? Tuto akci nelze vrátit.');
    if (!confirmed) return;
    const deletingId = cloudProjectId;
    const remaining = cloudProjects.filter(project => project.client_project_id !== deletingId);
    setProjectBusy(true);
    setCloudReady(false);
    ++cloudSaveVersionRef.current;
    try {
      const remainingScenes = await Promise.all(remaining.map(async project => {
        const remote = await loadPrivateStudioProject(session, project.client_project_id);
        if (!remote) throw new Error('Další projekt se nepodařilo načíst.');
        const parsed = parseStudioLayout(remote.scene, session.user.id);
        if (!parsed) throw new Error('Další projekt obsahuje neplatná data.');
        return { project, remote, parsed };
      }));
      const stillUsedAssets = new Set(remainingScenes.flatMap(item => item.parsed.objects.flatMap(object => object.assetPath ? [object.assetPath] : [])));
      const assetsToClean = currentRef.current.layout.objects
        .flatMap(object => object.assetPath ? [object.assetPath] : [])
        .filter(path => !stillUsedAssets.has(path));
      await deletePrivateStudioProject(session, deletingId);
      await Promise.allSettled([...new Set(assetsToClean)].map(path => deletePrivateStudioAsset(session, path)));
      setCloudProjects(remaining);
      const nextProject = remainingScenes[0]!.project;
      const remote = remainingScenes[0]!.remote;
      const parsed = remainingScenes[0]!.parsed;
      const next: StudioLayout = { ...parsed, projectName: remote.project_name };
      const nextSelected = next.objects[0]?.id ?? null;
      historyRef.current = [];
      redoRef.current = [];
      currentRef.current = { layout: next, selectedId: nextSelected };
      setLayout(next);
      setProjectName(next.projectName ?? 'Můj pokoj');
      setSelectedId(nextSelected);
      setCloudProjectId(nextProject.client_project_id);
      setSaved(saveStudio(next));
      setCloudStatus('saved');
      setCloudReady(true);
      setNotice('Projekt byl odstraněn.');
    } catch (error) {
      setCloudStatus('error');
      setCloudReady(true);
      setNotice(error instanceof Error ? error.message : 'Projekt se nepodařilo odstranit.');
    } finally {
      setProjectBusy(false);
    }
  };

  const pushHistory = (snapshot: StudioLayout) => {
    historyRef.current = [...historyRef.current.slice(-49), snapshot];
    redoRef.current = [];
    setHistoryVersion(version => version + 1);
  };

  const commit = (next: StudioLayout, recordHistory = true) => {
    const previous = currentRef.current.layout;
    if (recordHistory && previous !== next) pushHistory(previous);
    const named = { ...next, projectName: next.projectName ?? currentRef.current.layout.projectName ?? projectName };
    currentRef.current = { ...currentRef.current, layout: named };
    setLayout(named);
    setSaved(saveStudio(named));
  };

  const undo = () => {
    const previous = historyRef.current.pop();
    if (!previous) return;
    redoRef.current.push(currentRef.current.layout);
    setHistoryVersion(version => version + 1);
    const selectedStillExists = previous.objects.some(object => object.id === currentRef.current.selectedId)
      || (previous.walls ?? []).some(wall => wall.id === currentRef.current.selectedId)
      || (previous.openings ?? []).some(opening => opening.id === currentRef.current.selectedId);
    const nextSelected = selectedStillExists
      ? currentRef.current.selectedId
      : previous.objects[0]?.id ?? previous.walls?.[0]?.id ?? null;
    currentRef.current = { layout: previous, selectedId: nextSelected };
    setLayout(previous);
    setProjectName(previous.projectName ?? 'Můj pokoj');
    setSelectedId(nextSelected);
    setSaved(saveStudio(previous));
  };

  const redo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    historyRef.current.push(currentRef.current.layout);
    setHistoryVersion(version => version + 1);
    const selectedStillExists = next.objects.some(object => object.id === currentRef.current.selectedId)
      || (next.walls ?? []).some(wall => wall.id === currentRef.current.selectedId)
      || (next.openings ?? []).some(opening => opening.id === currentRef.current.selectedId);
    const nextSelected = selectedStillExists
      ? currentRef.current.selectedId
      : next.objects[0]?.id ?? next.walls?.[0]?.id ?? null;
    currentRef.current = { layout: next, selectedId: nextSelected };
    setLayout(next);
    setProjectName(next.projectName ?? 'Můj pokoj');
    setSelectedId(nextSelected);
    setSaved(saveStudio(next));
  };

  const moveObject = (id: string, x: number, z: number) => {
    const current = currentRef.current.layout;
    const next = { ...current, objects: current.objects.map(object => object.id === id ? constrainObject({ ...object, x, z }, current.roomWidth, current.roomDepth) : object) };
    commit(next, false);
  };

  const updateRoomDimension = (key: 'roomWidth' | 'roomDepth', rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    const value = key === 'roomWidth'
      ? Math.max(4, Math.min(12, Math.round(rawValue * 10) / 10))
      : Math.max(2.5, Math.min(8, Math.round(rawValue * 10) / 10));
    const current = currentRef.current.layout;
    const roomWidth = key === 'roomWidth' ? value : current.roomWidth ?? 6.4;
    const roomDepth = key === 'roomDepth' ? value : current.roomDepth ?? 2.5;
    const outOfBoundsPartition = (current.walls ?? []).find(wall =>
      !['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(wall.id)
      && [wall.start, wall.end].some(point =>
        Math.abs(point.x) > roomWidth / 2 + .001 || Math.abs(point.z) > roomDepth / 2 + .001
      )
    );
    if (outOfBoundsPartition) {
      setNotice('Místnost nelze zmenšit: nejdřív přesuň nebo uprav příčku „' + outOfBoundsPartition.id + '“, aby zůstala uvnitř nových rozměrů.');
      return;
    }
    commit({
      ...current,
      roomWidth,
      roomDepth,
      walls: resizeStudioPerimeterWalls(current.walls ?? [], roomWidth, roomDepth),
      openings: current.openings ?? [],
      objects: current.objects.map(object => constrainObject(object, roomWidth, roomDepth)),
    });
  };

  const addWall = (start: StudioPoint, end: StudioPoint) => {
    const current = currentRef.current.layout;
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    if (length < 0.4) {
      setNotice('Stěna musí být dlouhá alespoň 40 cm.');
      return;
    }
    let index = 0;
    while ((current.walls ?? []).some(wall => wall.id === 'wall-custom-' + index)) index += 1;
    const wall = createStudioWall(start, end, index);
    const next = { ...current, walls: [...(current.walls ?? []), wall], openings: current.openings ?? [] };
    commit(next);
    currentRef.current = { layout: next, selectedId: wall.id };
    setSelectedId(wall.id);
    setNotice('Nová stěna byla vytvořena. Uprav její výšku, tloušťku a materiál v panelu Vlastnosti.');
  };

  const addOpening = (point: StudioPoint, type: StudioOpening['type']) => {
    const current = currentRef.current.layout;
    const result = addStudioOpeningAtPoint(current.walls ?? [], current.openings ?? [], point, type);
    if (!result.opening) {
      setNotice(result.reason ?? 'Otvor se nepodařilo vložit.');
      return;
    }
    const next = { ...current, openings: [...(current.openings ?? []), result.opening] };
    commit(next);
    currentRef.current = { layout: next, selectedId: result.opening.id };
    setSelectedId(result.opening.id);
    setNotice(type === 'door' ? 'Dveře byly vloženy do stěny.' : 'Okno bylo vloženo do stěny.');
  };

  const patchWall = (id: string, values: Partial<StudioWall>) => {
    const current = currentRef.current.layout;
    const isPerimeter = ['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(id);
    if (isPerimeter && (values.start || values.end)) {
      setNotice('Tvar obvodové stěny uprav přes rozměry místnosti, aby zůstaly zachované rohy.');
      return;
    }
    const updated = (current.walls ?? []).map(wall => {
      if (wall.id !== id) return wall;
      const bounds = { x: (current.roomWidth ?? 6.4) / 2, z: (current.roomDepth ?? 2.5) / 2 };
      const next = { ...wall, ...values };
      if (values.start) next.start = {
        x: Math.max(-bounds.x, Math.min(bounds.x, values.start.x)),
        z: Math.max(-bounds.z, Math.min(bounds.z, values.start.z)),
      };
      if (values.end) next.end = {
        x: Math.max(-bounds.x, Math.min(bounds.x, values.end.x)),
        z: Math.max(-bounds.z, Math.min(bounds.z, values.end.z)),
      };
      return next;
    });
    const target = updated.find(wall => wall.id === id);
    if (!target || Math.hypot(target.end.x - target.start.x, target.end.z - target.start.z) < .4) {
      setNotice('Stěna musí zůstat dlouhá alespoň 40 cm.');
      return;
    }
    const targetOpenings = (current.openings ?? []).filter(opening => opening.wallId === id);
    const length = Math.hypot(target.end.x - target.start.x, target.end.z - target.start.z);
    if (targetOpenings.some(opening => length < opening.width + .2)) {
      setNotice('Stěna je příliš krátká pro stávající dveře nebo okna. Nejdřív zmenši nebo odstraň otvory.');
      return;
    }
    const adjustedOpenings = (current.openings ?? []).map(opening => {
      if (opening.wallId !== id) return opening;
      const width = opening.width;
      const sillHeight = opening.type === 'door' ? 0 : Math.min(opening.sillHeight, target.height - .4);
      return {
        ...opening,
        width,
        sillHeight,
        height: Math.min(opening.height, Math.max(.4, target.height - sillHeight)),
        position: Math.max((width / 2 + .1) / length, Math.min(1 - (width / 2 + .1) / length, opening.position)),
      };
    });
    const boundedOpenings = adjustedOpenings.filter(opening => opening.wallId === id);
    const overlaps = boundedOpenings.some((opening, index) => boundedOpenings.slice(index + 1).some(other =>
      Math.abs(other.position * length - opening.position * length) < (other.width + opening.width) / 2 + .02
    ));
    if (overlaps) {
      setNotice('Stěnu nelze zkrátit nebo přesunout, protože by se dveře či okna překrývaly.');
      return;
    }
    commit({ ...current, walls: updated, openings: adjustedOpenings });
  };

  const moveWallPoint = (id: string, endpoint: 'start' | 'end', point: StudioPoint) => {
    if (['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(id)) return;
    const current = currentRef.current.layout;
    const roomWidth = current.roomWidth ?? 6.4;
    const roomDepth = current.roomDepth ?? 2.5;
    const bounded = {
      x: Math.max(-roomWidth / 2, Math.min(roomWidth / 2, point.x)),
      z: Math.max(-roomDepth / 2, Math.min(roomDepth / 2, point.z)),
    };
    const walls = (current.walls ?? []).map(wall => wall.id === id
      ? { ...wall, [endpoint]: bounded }
      : wall);
    const target = walls.find(wall => wall.id === id);
    if (!target) return;
    const length = Math.hypot(target.end.x - target.start.x, target.end.z - target.start.z);
    if (length < .4) return;
    const wallOpenings = (current.openings ?? []).filter(opening => opening.wallId === id);
    if (wallOpenings.some(opening => length < opening.width + .2)) return;
    const openings = (current.openings ?? []).map(opening => {
      if (opening.wallId !== id) return opening;
      const margin = (opening.width / 2 + .1) / length;
      return { ...opening, position: Math.max(margin, Math.min(1 - margin, opening.position)) };
    });
    const boundedOpenings = openings.filter(opening => opening.wallId === id);
    if (boundedOpenings.some((opening, index) => boundedOpenings.slice(index + 1).some(other =>
      Math.abs(other.position * length - opening.position * length) < (other.width + opening.width) / 2 + .02
    ))) return;
    commit({ ...current, walls, openings }, false);
  };

  const patchOpening = (id: string, values: Partial<StudioOpening>) => {
    const current = currentRef.current.layout;
    const opening = (current.openings ?? []).find(item => item.id === id);
    if (!opening) return;
    const wall = (current.walls ?? []).find(item => item.id === opening.wallId);
    if (!wall) return;
    const type = values.type ?? opening.type;
    const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
    const width = Math.max(.4, Math.min(length - .2, values.width ?? opening.width));
    const sillHeight = type === 'door' ? 0 : Math.max(0, Math.min(wall.height - .4, values.sillHeight ?? opening.sillHeight));
    const height = Math.max(.4, Math.min(wall.height - sillHeight, values.height ?? opening.height));
    const position = Math.max((width / 2 + .1) / length, Math.min(1 - (width / 2 + .1) / length, values.position ?? opening.position));
    const nextOpening = { ...opening, ...values, type, width, sillHeight, height, position };
    const overlaps = (current.openings ?? []).some(other => {
      if (other.id === id || other.wallId !== opening.wallId) return false;
      return Math.abs(other.position * length - position * length) < (other.width + width) / 2 + .02;
    });
    if (overlaps) {
      setNotice('Otvor nelze přesunout ani zvětšit, protože by se překrýval s dalším otvorem.');
      return;
    }
    commit({ ...current, openings: (current.openings ?? []).map(item => item.id === id ? nextOpening : item) });
  };

  const deleteSelectedArchitecture = () => {
    const current = currentRef.current.layout;
    if ((current.walls ?? []).some(wall => wall.id === selectedId)) {
      const wall = current.walls.find(item => item.id === selectedId);
      if (wall && ['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(wall.id)) {
        setNotice('Obvodovou stěnu nelze odstranit. Uprav její rozměry nebo přidej otvor.');
        return;
      }
      const next = {
        ...current,
        walls: (current.walls ?? []).filter(wall => wall.id !== selectedId),
        openings: (current.openings ?? []).filter(opening => opening.wallId !== selectedId),
      };
      commit(next);
      currentRef.current = { layout: currentRef.current.layout, selectedId: null };
      setSelectedId(null);
      setNotice('Stěna a její otvory byly odstraněny.');
      return;
    }
    if ((current.openings ?? []).some(opening => opening.id === selectedId)) {
      const next = { ...current, openings: (current.openings ?? []).filter(opening => opening.id !== selectedId) };
      commit(next);
      currentRef.current = { layout: currentRef.current.layout, selectedId: null };
      setSelectedId(null);
      setNotice('Dveře nebo okno byly odstraněny.');
    }
  };

  const duplicateSelected = () => {
    const current = currentRef.current;
    if (!current.selectedId) return;
    const result = applyStudioAction(current.layout, { operation: 'duplicate', objectId: current.selectedId }, current.selectedId);
    if (!result) return;
    commit(result.layout);
    currentRef.current = { ...currentRef.current, selectedId: result.selectedId };
    setSelectedId(result.selectedId);
  };

  const addCatalog = (catalogId: StudioCatalogId) => {
    const current = currentRef.current;
    const entry = STUDIO_CATALOG.find(item => item.id === catalogId);
    if (!entry) return;
    let index = 0;
    while (current.layout.objects.some(object => object.id === 'catalog-' + catalogId + '-' + index)) index += 1;
    const selectedObject = current.layout.objects.find(object => object.id === current.selectedId);
    const object = constrainObject(createCatalogObject(
      entry,
      index,
      selectedObject ? Math.min((current.layout.roomWidth ?? 6.4) / 2 - .5, selectedObject.x + .9) : undefined,
      selectedObject?.z,
    ), current.layout.roomWidth, current.layout.roomDepth);
    const next = { ...current.layout, objects: [...current.layout.objects, object] };
    commit(next);
    currentRef.current = { layout: currentRef.current.layout, selectedId: object.id };
    setSelectedId(object.id);
  };

  const applyRoomTemplate = () => {
    const template = STUDIO_TEMPLATES.find(item => item.id === templateId);
    if (!template) return;
    if (!window.confirm('Použít šablonu „' + template.label + '“? Aktuální rozmístění nábytku a příček bude nahrazeno novým návrhem.')) return;
    const next = createStudioTemplate(templateId);
    pushHistory(currentRef.current.layout);
    commit(next, false);
    const nextSelected = next.objects[0]?.id ?? next.walls[0]?.id ?? null;
    currentRef.current = { layout: next, selectedId: nextSelected };
    setLayout(next);
    setProjectName(next.projectName ?? template.label);
    setSelectedId(nextSelected);
    setDisplayMode('2d');
    setPlanTool('select');
    setSaved(saveStudio(next));
    setNotice('Načetl jsem šablonu „' + template.label + '“. Nyní můžeš upravit stěny, otvory i nábytek.');
  };

  const exportFile = (name: string, text: string, type: string) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const exportProject = () => exportFile('room-ai-studio-navrh.json', JSON.stringify(layout, null, 2), 'application/json');
  const exportPlan = () => exportFile('room-ai-studio-pudorys.svg', buildStudioPlanSvg(layout), 'image/svg+xml;charset=utf-8');
  const exportInventory = () => exportFile('room-ai-studio-nabytek.csv', buildStudioInventoryCsv(layout), 'text/csv;charset=utf-8');

  const exportProjectArchive = async () => {
    try {
      const session = sessionRef.current;
      const assetPaths = [...new Set(layout.objects.flatMap(object => object.assetPath ? [object.assetPath] : []))];
      if (assetPaths.length && !session) throw new Error('Pro export projektu s vlastními modely se přihlas ke svému účtu JARVIS.');
      const files: { name: string; data: Uint8Array }[] = [];
      const replacements = new Map<string, string>();
      for (const path of assetPaths) {
        const assetName = path.split('/').at(-1);
        if (!assetName || !/^[0-9a-f-]{36}\.glb$/i.test(assetName)) throw new Error('Projekt obsahuje neplatný odkaz na 3D model.');
        const bytes = new Uint8Array(await loadPrivateStudioAsset(session!, path));
        const archivePath = 'assets/' + assetName;
        replacements.set(path, archivePath);
        files.push({ name: archivePath, data: bytes });
      }
      const portableScene = {
        ...layout,
        objects: layout.objects.map(object => object.assetPath
          ? { ...object, assetPath: replacements.get(object.assetPath) }
          : object),
      };
      files.unshift({ name: 'scene.json', data: new TextEncoder().encode(JSON.stringify(portableScene, null, 2)) });
      const archive = encodeStudioZip(files);
      const blob = new Blob([archive.slice().buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const name = (projectName || 'room-ai-studio').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 40);
      anchor.href = url;
      anchor.download = (name || 'room-ai-studio') + '.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      setNotice('Kompletní ZIP archiv projektu byl vytvořen.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Projekt se nepodařilo zabalit.');
    }
  };

  const exportBlenderRenderPack = async () => {
    if (renderExporting) return;
    const exportScene = exportRenderPackRef.current;
    if (!exportScene) {
      setNotice('3D scéna ještě není připravená. Počkej, až se místnost zobrazí.');
      return;
    }
    setRenderExporting(true);
    try {
      const glb = await exportScene();
      const archive = encodeStudioRenderPackZip(glb);
      const blob = new Blob([archive.slice().buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const safeName = (projectName || 'room-ai-studio')
        .normalize('NFD')
        .replace(/[\\u0300-\\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = (safeName || 'room-ai-studio') + '-blender-cycles.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      setNotice('Renderovací balíček pro Blender Cycles je připravený. Obsahuje scénu, skript i návod.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Balíček pro Blender se nepodařilo vytvořit.');
    } finally {
      setRenderExporting(false);
    }
  };

  const importGlbModel = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const session = sessionRef.current;
    if (!session) {
      setNotice('Pro import 3D modelů se nejprve přihlas ke svému účtu JARVIS.');
      return;
    }
    try {
      if (!file.name.toLowerCase().endsWith('.glb')) throw new Error('Zatím podporuji pouze soubory .glb.');
      const buffer = await file.arrayBuffer();
      await validateStudioGlb(buffer);
      const assetId = crypto.randomUUID();
      const assetPath = session.user.id + '/' + assetId + '.glb';
      await uploadPrivateStudioAsset(session, assetPath, file);
      const name = file.name.replace(/\.glb$/i, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Vlastní 3D model';
      const current = currentRef.current.layout;
      const selectedObject = current.objects.find(object => object.id === currentRef.current.selectedId);
      const object = constrainObject({
        id: 'glb-' + assetId,
        kind: 'custom',
        name,
        assetPath,
        x: selectedObject ? selectedObject.x + 0.9 : 0,
        z: selectedObject?.z ?? 0,
        rot: 0,
        color: '#b7c4bd',
        variant: 'glb',
        width: 1,
        height: 1,
        depth: 1,
        material: 'standard',
      }, current.roomWidth, current.roomDepth);
      const next = { ...current, objects: [...current.objects, object] };
      commit(next);
      currentRef.current = { layout: next, selectedId: object.id };
      setSelectedId(object.id);
      setNotice('3D model byl bezpečně uložen do soukromého úložiště a přidán do místnosti.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : '3D model se nepodařilo importovat.');
    }
  };

  const importProjectArchive = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const session = sessionRef.current;
    if (!session) {
      setNotice('Pro import kompletního ZIP projektu se přihlas ke svému účtu JARVIS.');
      return;
    }
    if (!file.name.toLowerCase().endsWith('.zip') || file.size > 50 * 1024 * 1024) {
      setNotice('Vyber platný ZIP archiv ROOM AI STUDIO do velikosti 50 MB.');
      return;
    }
    setProjectBusy(true);
    const uploadedPaths: string[] = [];
    try {
      await savePrivateStudioProject(session, cloudProjectId, {
        projectName: currentRef.current.layout.projectName ?? projectName,
        scene: currentRef.current.layout,
      });
      setCloudReady(false);
      ++cloudSaveVersionRef.current;
      const archive = decodeStudioZip(new Uint8Array(await file.arrayBuffer()));
      const sceneBytes = archive.get('scene.json');
      if (!sceneBytes) throw new Error('ZIP archiv neobsahuje scénu.');
      const rawScene = JSON.parse(new TextDecoder().decode(sceneBytes)) as unknown;
      if (!rawScene || typeof rawScene !== 'object' || !Array.isArray((rawScene as { objects?: unknown }).objects)) {
        throw new Error('Soubor scene.json nemá platnou strukturu.');
      }
      const rawObjects = (rawScene as { objects: unknown[] }).objects;
      const assetNames = new Set([...archive.keys()].filter(name => name.startsWith('assets/')));
      const referencedAssets = new Set<string>();
      const replacements = new Map<string, string>();
      const pendingAssets: { path: string; data: Uint8Array }[] = [];
      for (const rawObject of rawObjects) {
        if (!rawObject || typeof rawObject !== 'object') continue;
        const object = rawObject as Record<string, unknown>;
        if (object.assetPath === undefined) continue;
        if (typeof object.assetPath !== 'string' || !/^assets\/[0-9a-f-]{36}\.glb$/i.test(object.assetPath)) {
          throw new Error('Archiv obsahuje neplatný odkaz na 3D model.');
        }
        const archivePath = object.assetPath;
        referencedAssets.add(archivePath);
        let destination = replacements.get(archivePath);
        if (!destination) {
          const modelData = archive.get(archivePath);
          if (!modelData) throw new Error('V archivu chybí soubor ' + archivePath + '.');
          const buffer = modelData.slice().buffer as ArrayBuffer;
          await validateStudioGlb(buffer);
          const assetId = crypto.randomUUID();
          destination = session.user.id + '/' + assetId + '.glb';
          replacements.set(archivePath, destination);
          pendingAssets.push({ path: destination, data: modelData });
        }
        object.assetPath = destination;
      }
      if ([...assetNames].some(name => !referencedAssets.has(name))) {
        throw new Error('Archiv obsahuje nepoužitý 3D soubor.');
      }
      const parsed = parseStudioLayout(rawScene, session.user.id);
      if (!parsed) throw new Error('Scéna v archivu neprošla bezpečnostní kontrolou.');
      for (const asset of pendingAssets) {
        const bytes = asset.data.slice();
        const modelFile = new File([bytes.buffer as ArrayBuffer], asset.path.split('/').at(-1) ?? 'model.glb', { type: 'model/gltf-binary' });
        await uploadPrivateStudioAsset(session, asset.path, modelFile);
        uploadedPaths.push(asset.path);
      }
      const newProjectId = 'project-' + crypto.randomUUID();
      await savePrivateStudioProject(session, newProjectId, {
        projectName: parsed.projectName ?? 'Importovaný projekt',
        scene: parsed,
      });
      const summary: StudioProjectSummary = {
        client_project_id: newProjectId,
        project_name: parsed.projectName ?? 'Importovaný projekt',
        updated_at: new Date().toISOString(),
      };
      const nextSelected = parsed.objects[0]?.id ?? null;
      historyRef.current = [];
      redoRef.current = [];
      currentRef.current = { layout: parsed, selectedId: nextSelected };
      setLayout(parsed);
      setProjectName(parsed.projectName ?? 'Importovaný projekt');
      setSelectedId(nextSelected);
      setCloudProjectId(newProjectId);
      setCloudProjects(projects => [summary, ...projects]);
      setSaved(saveStudio(parsed));
      setCloudStatus('saved');
      setCloudReady(true);
      setNotice('Projekt včetně ' + pendingAssets.length + ' 3D modelů byl importován jako nový cloudový projekt.');
    } catch (error) {
      await Promise.allSettled(uploadedPaths.map(path => deletePrivateStudioAsset(session, path)));
      setCloudReady(true);
      setCloudStatus('error');
      setNotice(error instanceof Error ? error.message : 'ZIP projekt se nepodařilo načíst.');
    } finally {
      setProjectBusy(false);
    }
  };

  const importProject = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('Soubor je příliš velký (maximum 2 MB).');
      const parsed = parseStudioLayout(JSON.parse(await file.text()) as unknown, sessionRef.current?.user.id);
      if (!parsed) throw new Error('Soubor nemá platnou strukturu ROOM AI STUDIO.');
      const imported = { ...parsed, projectName: parsed.projectName ?? file.name.replace(/\.json$/i, '').slice(0, 60) };
      commit(imported);
      setProjectName(imported.projectName ?? 'Můj pokoj');
      const firstSelection = imported.objects[0]?.id ?? imported.walls[0]?.id ?? imported.openings[0]?.id ?? null;
      currentRef.current = { layout: imported, selectedId: firstSelection };
      setSelectedId(firstSelection);
      setNotice('Návrh byl úspěšně načten.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Soubor se nepodařilo načíst.');
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'z' && event.shiftKey) { event.preventDefault(); redo(); }
      else if (event.key.toLowerCase() === 'z') { event.preventDefault(); undo(); }
      else if (event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
        return constrainObject(next, currentRef.current.layout.roomWidth, currentRef.current.layout.roomDepth);
      }),
    });
  };

  const add = (kind: FurnitureId) => {
    const current = currentRef.current.layout;
    let index = 0;
    while (current.objects.some(object => object.id === kind + '-' + index)) index += 1;
    const createdObject = createStudioObject(kind, index);
    createdObject.x = Math.min((current.roomWidth ?? 6.4) / 2 - .5, createdObject.x + current.objects.filter(item => item.kind === kind).length * .35);
    const object = constrainObject(createdObject, current.roomWidth, current.roomDepth);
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
      commit(result.layout);
      currentRef.current = { layout: currentRef.current.layout, selectedId: result.selectedId };
      setSelectedId(result.selectedId);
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
  const selectedWall = (layout.walls ?? []).find(wall => wall.id === selectedId);
  const filteredCatalog = useMemo(() => {
    const query = catalogSearch.trim().toLocaleLowerCase('cs-CZ');
    return STUDIO_CATALOG.filter(entry =>
      (catalogCategory === 'all' || entry.category === catalogCategory)
      && (!query || entry.label.toLocaleLowerCase('cs-CZ').includes(query))
    );
  }, [catalogSearch, catalogCategory]);
  const selectedOpening = (layout.openings ?? []).find(opening => opening.id === selectedId);
  const canUndo = historyRef.current.length > 0;
  const canRedo = redoRef.current.length > 0;
  void historyVersion;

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
      <div className="studio-project-controls">
        <label className="studio-project-name"><span>NÁZEV PROJEKTU</span><input maxLength={60} value={projectName} onChange={event => {
          const value = event.target.value;
          setProjectName(value);
          commit({ ...currentRef.current.layout, projectName: value });
        }} aria-label="Název projektu" /></label>
        {sessionRef.current && <div className="studio-project-select">
          <label><span>CLOUD PROJEKT</span>
            <select value={cloudProjectId} disabled={projectBusy} onChange={event => void selectCloudProject(event.currentTarget.value)}>
              {cloudProjects.map(project => <option key={project.client_project_id} value={project.client_project_id}>{project.project_name}</option>)}
            </select>
          </label>
          <Button size="icon" variant="ghost" disabled={projectBusy} onClick={() => void createCloudProject()} title="Vytvořit nový cloudový projekt" aria-label="Nový cloudový projekt"><FolderPlus /></Button>
          <Button size="icon" variant="ghost" disabled={projectBusy || cloudProjects.length <= 1} onClick={() => void removeCloudProject()} title="Odstranit aktuální cloudový projekt" aria-label="Odstranit cloudový projekt"><Trash2 /></Button>
        </div>}
      </div>
      <div className="studio-header-actions">
        <Button size="icon" variant="ghost" disabled={!canUndo} onClick={undo} title="Zpět (Ctrl+Z)" aria-label="Zpět"><Undo2 /></Button>
        <Button size="icon" variant="ghost" disabled={!canRedo} onClick={redo} title="Vpřed (Ctrl+Shift+Z)" aria-label="Vpřed"><Redo2 /></Button>
        <Button size="icon" variant="ghost" disabled={!selected} onClick={duplicateSelected} title="Duplikovat vybraný objekt" aria-label="Duplikovat objekt"><Copy /></Button>
        <Button size="icon" variant="ghost" onClick={exportProject} title="Exportovat návrh JSON" aria-label="Exportovat JSON"><Download /></Button>
        <Button size="icon" variant="ghost" disabled={projectBusy} onClick={() => void exportProjectArchive()} title="Exportovat kompletní projekt ZIP včetně 3D modelů" aria-label="Exportovat kompletní projekt ZIP"><Archive /></Button>
        <Button size="icon" variant="ghost" onClick={() => importInputRef.current?.click()} title="Importovat návrh JSON" aria-label="Importovat JSON"><Upload /></Button>
        <Button size="icon" variant="ghost" disabled={!sessionRef.current || projectBusy} onClick={() => archiveInputRef.current?.click()} title="Importovat celý projekt ZIP" aria-label="Importovat projekt ZIP"><FolderPlus /></Button>
        <Button size="icon" variant="ghost" disabled={!sessionRef.current || projectBusy} onClick={() => glbInputRef.current?.click()} title="Importovat 3D model GLB" aria-label="Importovat 3D model"><FileUp /></Button>
        <input ref={importInputRef} className="studio-hidden-input" type="file" accept=".json,application/json" onChange={event => void importProject(event)} />
        <input ref={glbInputRef} className="studio-hidden-input" type="file" accept=".glb,model/gltf-binary" onChange={event => void importGlbModel(event)} />
        <input ref={archiveInputRef} className="studio-hidden-input" type="file" accept=".zip,application/zip" onChange={event => void importProjectArchive(event)} />
      </div>
      <span className="studio-save" title={cloudStatus === 'error' ? 'Cloud není dostupný; lokální záloha v tomto prohlížeči je zachována.' : undefined}>
        <Check size={14} />
        {cloudStatus === 'checking' ? 'Načítám návrh…' : cloudStatus === 'saving' ? 'Ukládám…' : cloudStatus === 'saved' ? 'Uloženo v cloudu' : cloudStatus === 'error' ? 'Cloud nedostupný' : saved ? 'Uloženo lokálně' : 'Uložení selhalo'}
      </span>
    </header>

    <div className="studio-workspace">
      <aside className="studio-library">
        <div className="studio-section-title">Základní modely <span>04</span></div>
        <div className="studio-library-items">
          {(Object.keys(icons) as FurnitureId[]).map(kind => {
            const Icon = icons[kind];
            return <Button className="studio-library-item" variant="ghost" key={kind} onClick={() => add(kind)}>
              <Icon /><span>{FURNITURE_LABELS[kind]}</span><Plus size={14} />
            </Button>;
          })}
        </div>
        <div className="studio-section-title studio-catalog-heading">Katalog nábytku <span>{STUDIO_CATALOG.length}</span></div>
        <div className="studio-catalog-filters">
          <input type="search" value={catalogSearch} onChange={event => setCatalogSearch(event.currentTarget.value)} placeholder="Hledat nábytek…" aria-label="Hledat v katalogu nábytku" />
          <select value={catalogCategory} onChange={event => setCatalogCategory(event.currentTarget.value as StudioCatalogEntry['category'] | 'all')} aria-label="Filtrovat kategorii nábytku">
            <option value="all">Všechny kategorie</option>
            <option value="Ložnice">Ložnice</option><option value="Obývací pokoj">Obývací pokoj</option>
            <option value="Pracovna">Pracovna</option><option value="Dekorace">Dekorace</option>
          </select>
        </div>
        <div className="studio-catalog-items">
          {filteredCatalog.map(entry => <Button key={entry.id} className="studio-catalog-item" variant="ghost" onClick={() => addCatalog(entry.id)}>
            <Cuboid /><span>{entry.label}</span><Plus size={13} />
          </Button>)}
          {filteredCatalog.length === 0 && <div className="studio-catalog-empty">Nic jsme nenašli. Zkus jiný název nebo kategorii.</div>}
        </div>
        <div className="studio-template-panel">
          <div className="studio-section-title">Rychlý začátek <span>ŠABLONY</span></div>
          <label>Typ místnosti<select value={templateId} onChange={event => setTemplateId(event.currentTarget.value as StudioTemplateId)}>
            {STUDIO_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}
          </select></label>
          <p>{STUDIO_TEMPLATES.find(template => template.id === templateId)?.description}</p>
          <Button size="sm" className="studio-template-apply" variant="secondary" onClick={applyRoomTemplate}><Plus size={14} /> Použít šablonu</Button>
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
        <div className="studio-section-title studio-architecture-heading">Stavba <span>{(layout.walls ?? []).length}</span></div>
        <div className="studio-architecture-list">
          {(layout.walls ?? []).map((wall, index) => <Button key={wall.id} variant="ghost" className={selectedId === wall.id ? 'studio-object active' : 'studio-object'} onClick={() => setSelectedId(wall.id)}>
            <span className="studio-wall-swatch" style={{ background: wall.color }} /> <span>Stěna {index + 1} · {Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z).toFixed(1)} m</span>
          </Button>)}
          {(layout.openings ?? []).map((opening, index) => <Button key={opening.id} variant="ghost" className={selectedId === opening.id ? 'studio-object active' : 'studio-object'} onClick={() => setSelectedId(opening.id)}>
            <span className="studio-opening-mark">{opening.type === 'door' ? 'D' : 'O'}</span><span>{opening.type === 'door' ? 'Dveře' : 'Okno'} {index + 1}</span>
          </Button>)}
        </div>
        <div className="studio-room-settings">
          <div className="studio-section-title">Rozměry místnosti <span>m</span></div>
          <div className="studio-room-dimensions">
            <label>Šířka<input type="number" min="4" max="12" step="0.1" value={(layout.roomWidth ?? 6.4).toFixed(1)}
              onChange={event => updateRoomDimension('roomWidth', event.currentTarget.valueAsNumber)} /></label>
            <label>Hloubka<input type="number" min="2.5" max="8" step="0.1" value={(layout.roomDepth ?? 2.5).toFixed(1)}
              onChange={event => updateRoomDimension('roomDepth', event.currentTarget.valueAsNumber)} /></label>
          </div>
        </div>
        <div className="studio-floor-settings">
          <div className="studio-section-title">Podlahová krytina <span>MATERIÁL</span></div>
          <label>Typ povrchu<select value={layout.floorMaterial ?? 'oak'} onChange={event => commit({ ...currentRef.current.layout, floorMaterial: event.currentTarget.value as NonNullable<StudioLayout['floorMaterial']> })}>
            <option value="oak">Dubové parkety</option><option value="tile">Keramická dlažba</option><option value="concrete">Beton</option><option value="carpet">Koberec</option>
          </select></label>
          <label className="studio-color">Odstín<input type="color" value={layout.floorColor ?? '#9b8064'} onChange={event => commit({ ...currentRef.current.layout, floorColor: event.currentTarget.value })} /><span>{(layout.floorColor ?? '#9b8064').toUpperCase()}</span></label>
        </div>
        <label className="studio-environment">Prostředí
          <select value={layout.env} onChange={event => commit({ ...layout, env: event.target.value as RoomEnvironment })}>
            {Object.entries(ENVIRONMENTS).map(([id, environment]) => <option key={id} value={id}>{environment.label}</option>)}
          </select>
        </label>
      </aside>

      <section className="studio-viewport">
        {displayMode === '3d'
          ? <StudioCanvas layout={layout} session={sessionRef.current} captureRef={renderCaptureRef} exportRenderPackRef={exportRenderPackRef} showAllWalls={showAllWalls} selectedId={selectedId} onSelect={setSelectedId} onMove={moveObject}
              onMoveStart={() => pushHistory(currentRef.current.layout)} onMoveEnd={() => setSaved(saveStudio(currentRef.current.layout))}
              snapToGrid={snapToGrid} mode={mode} view={view} />
          : <StudioPlanView layout={layout} selectedId={selectedId} tool={planTool} onSelect={setSelectedId} onMove={moveObject} onMoveWallPoint={moveWallPoint} onAddWall={addWall} onAddOpening={addOpening} snapToGrid={snapToGrid}
              onMoveStart={() => pushHistory(currentRef.current.layout)} onMoveEnd={() => setSaved(saveStudio(currentRef.current.layout))} />}
        <div className="studio-toolbar">
          {displayMode === '3d' && <>
            <Button variant={mode === 'orbit' ? 'secondary' : 'ghost'} size="icon" title="Výběr a kamera" aria-label="Výběr a kamera" onClick={() => setMode('orbit')}><MousePointer2 /></Button>
            <Button variant={mode === 'move' ? 'secondary' : 'ghost'} size="icon" title="Posouvat nábytek" aria-label="Posouvat nábytek" onClick={() => setMode('move')}><Hand /></Button>
            <span />
          </>}
          {displayMode === '2d' && <>
            <Button variant={planTool === 'select' ? 'secondary' : 'ghost'} size="sm" onClick={() => setPlanTool('select')}>Výběr</Button>
            <Button variant={planTool === 'wall' ? 'secondary' : 'ghost'} size="sm" onClick={() => setPlanTool('wall')}>+ Stěna</Button>
            <Button variant={planTool === 'door' ? 'secondary' : 'ghost'} size="sm" onClick={() => setPlanTool('door')}>+ Dveře</Button>
            <Button variant={planTool === 'window' ? 'secondary' : 'ghost'} size="sm" onClick={() => setPlanTool('window')}>+ Okno</Button>
            <span />
          </>}
          <Button variant="ghost" size="icon" aria-label="Zachytit mřížku 10 cm" title={snapToGrid ? 'Přichytávání k mřížce zapnuto' : 'Přichytávání k mřížce vypnuto'} onClick={() => setSnapToGrid(value => !value)}><Grid3X3 /></Button>
          {displayMode === '3d' && <Button variant={showAllWalls ? 'secondary' : 'ghost'} size="sm" onClick={() => setShowAllWalls(value => !value)} title="Přepnout mezi pohledem s otevřeným rohem a všemi stěnami">{showAllWalls ? 'Všechny stěny' : 'Otevřený řez'}</Button>}
          <Button variant={displayMode === '3d' ? 'secondary' : 'ghost'} size="sm" onClick={() => setDisplayMode('3d')}>3D</Button>
          <Button variant={displayMode === '2d' ? 'secondary' : 'ghost'} size="sm" onClick={() => setDisplayMode('2d')}>2D</Button>
          {displayMode === '3d' && <Button variant="ghost" size="icon" aria-label="Exportovat 3D pohled do PNG" title="Exportovat 3D pohled do PNG" onClick={() => renderCaptureRef.current?.()}><Download /></Button>}
          {displayMode === '3d' && <Button variant="ghost" size="sm" disabled={renderExporting} aria-label="Exportovat renderovací balíček pro Blender Cycles" title="Stáhnout bezplatný fotorealistický renderovací balíček pro Blender Cycles" onClick={() => void exportBlenderRenderPack()}><Cuboid size={15} />{renderExporting ? 'Export…' : 'Blender'}</Button>}
          <Button variant="ghost" size="icon" aria-label="Výchozí kamera" title="Výchozí kamera" onClick={() => setView(value => value + 1)} disabled={displayMode !== '3d'}><RotateCcw /></Button>
        </div>
        <div className="studio-view-label"><span /> {displayMode === '3d' ? 'PERSPEKTIVA · 3D' : 'PŮDORYS · 2D'} <small>{String(layout.objects.length).padStart(2, '0')}</small></div>
        {displayMode === '3d' && <div className="studio-scale">1 m <i /></div>}
      </section>

      <aside className="studio-properties">
        <div className="studio-section-title">Vlastnosti <Cuboid size={15} /></div>
        {selected ? <>
          
          <div className="studio-selected-title"><span>{selected.kind === 'custom' ? selected.name || 'Vlastní model' : FURNITURE_LABELS[selected.kind]}</span>
            <Button variant="ghost" size="icon" aria-label="Duplikovat objekt" title="Duplikovat objekt" onClick={duplicateSelected}><Copy /></Button>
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
          <div className="studio-property-group"><h2>Měřítko modelu · násobek</h2><div className="studio-fields">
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
        </> : selectedWall ? <>
          <div className="studio-selected-title">
            <span>Stěna</span>
            <Button variant="ghost" size="icon" aria-label="Odstranit stěnu" title="Odstranit stěnu" onClick={deleteSelectedArchitecture}><Trash2 /></Button>
          </div>
          <div className="studio-property-group"><h2>Geometrie · metry</h2><div className="studio-fields">
            <label>Výška<input type="number" min="2" max="4" step="0.05" value={selectedWall.height} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { height: Math.max(2, Math.min(4, n)) }); }} /></label>
            <label>Tloušťka<input type="number" min="0.06" max="0.4" step="0.01" value={selectedWall.thickness} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { thickness: Math.max(.06, Math.min(.4, n)) }); }} /></label>
            <label>Délka<input type="number" value={Number(Math.hypot(selectedWall.end.x - selectedWall.start.x, selectedWall.end.z - selectedWall.start.z).toFixed(2))} disabled /></label>
          </div></div>
          <div className="studio-property-group"><h2>Materiál stěny</h2>
            <label>Typ<select value={selectedWall.material} onChange={event => patchWall(selectedWall.id, { material: event.currentTarget.value as StudioWall['material'] })}>
              <option value="plaster">Omítka</option><option value="brick">Cihla</option><option value="concrete">Beton</option><option value="wood">Dřevo</option><option value="glass">Sklo</option>
            </select></label>
            <label className="studio-color">Barva<input type="color" value={selectedWall.color} onChange={event => patchWall(selectedWall.id, { color: event.currentTarget.value })} /><span>{selectedWall.color.toUpperCase()}</span></label>
          </div>
          <div className="studio-property-group"><h2>Umístění · metry</h2><div className="studio-fields">
            <label>Začátek X<input type="number" step="0.1" disabled={['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(selectedWall.id)} value={selectedWall.start.x} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { start: { ...selectedWall.start, x: n } }); }} /></label>
            <label>Začátek Z<input type="number" step="0.1" disabled={['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(selectedWall.id)} value={selectedWall.start.z} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { start: { ...selectedWall.start, z: n } }); }} /></label>
            <label>Konec X<input type="number" step="0.1" disabled={['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(selectedWall.id)} value={selectedWall.end.x} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { end: { ...selectedWall.end, x: n } }); }} /></label>
            <label>Konec Z<input type="number" step="0.1" disabled={['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(selectedWall.id)} value={selectedWall.end.z} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchWall(selectedWall.id, { end: { ...selectedWall.end, z: n } }); }} /></label>
            {['wall-north', 'wall-east', 'wall-south', 'wall-west'].includes(selectedWall.id) && <p className="studio-wall-note">Tvar obvodových stěn se řídí rozměry místnosti. Vnitřní příčky lze upravovat tažením bodů v půdorysu.</p>}
          </div></div>
        </> : selectedOpening ? <>
          <div className="studio-selected-title">
            <span>{selectedOpening.type === 'door' ? 'Dveře' : 'Okno'}</span>
            <Button variant="ghost" size="icon" aria-label="Odstranit otvor" title="Odstranit dveře nebo okno" onClick={deleteSelectedArchitecture}><Trash2 /></Button>
          </div>
          <div className="studio-property-group"><h2>Otvor ve stěně</h2>
            <label>Typ<select value={selectedOpening.type} onChange={event => {
              const type = event.currentTarget.value as StudioOpening['type'];
              patchOpening(selectedOpening.id, { type, width: type === 'door' ? .9 : 1.2, height: type === 'door' ? 2.1 : 1.15, sillHeight: type === 'door' ? 0 : .9 });
            }}><option value="door">Dveře</option><option value="window">Okno</option></select></label>
            <div className="studio-fields">
              <label>Šířka · m<input type="number" min="0.4" max="2.4" step="0.05" value={selectedOpening.width} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchOpening(selectedOpening.id, { width: Math.max(.4, Math.min(2.4, n)) }); }} /></label>
              <label>Výška · m<input type="number" min="0.4" max="2.7" step="0.05" value={selectedOpening.height} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchOpening(selectedOpening.id, { height: Math.max(.4, Math.min(2.7, n)) }); }} /></label>
              {selectedOpening.type === 'window' && <label>Výška parapetu · m<input type="number" min="0" max="2" step="0.05" value={selectedOpening.sillHeight} onChange={event => { const n = event.currentTarget.valueAsNumber; if (Number.isFinite(n)) patchOpening(selectedOpening.id, { sillHeight: Math.max(0, Math.min(2, n)) }); }} /></label>}
            </div>
            <label>Poloha středu od začátku stěny · m<input type="number" step="0.05"
              min={(() => { const wall = (layout.walls ?? []).find(item => item.id === selectedOpening.wallId); return wall ? Number((selectedOpening.width / 2 + .1).toFixed(2)) : 0; })()}
              max={(() => { const wall = (layout.walls ?? []).find(item => item.id === selectedOpening.wallId); return wall ? Number((Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z) - selectedOpening.width / 2 - .1).toFixed(2)) : 0; })()}
              value={(() => { const wall = (layout.walls ?? []).find(item => item.id === selectedOpening.wallId); return wall ? Number((selectedOpening.position * Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z)).toFixed(2)) : 0; })()}
              onChange={event => {
                const n = event.currentTarget.valueAsNumber;
                const wall = (layout.walls ?? []).find(item => item.id === selectedOpening.wallId);
                if (wall && Number.isFinite(n)) {
                  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
                  patchOpening(selectedOpening.id, { position: n / length });
                }
              }} /></label>
          </div>
        </> : <div className="studio-empty"><MousePointer2 /><p>Vyber stěnu, dveře, okno nebo nábytek</p></div>}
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
      <div className="studio-chat-status" role="status">{notice || (!sessionReady ? 'Připravuji bezpečné přihlášení…' : sessionRef.current ? 'AI může přímo upravovat objekty ve scéně.' : 'Pro AI chat se přihlas ke svému účtu JARVIS.')}<span>{layout.objects.length} objektů · {(layout.walls ?? []).length} stěn · {(layout.openings ?? []).length} otvorů · <button type="button" onClick={exportPlan}>Půdorys SVG</button> · <button type="button" onClick={exportInventory}>Seznam nábytku CSV</button></span></div>
    </footer>
  </main>;
}
