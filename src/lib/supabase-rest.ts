const SUPABASE_URL = "https://ntzjirsejfvgvuhmbqvt.supabase.co";
const SUPABASE_KEY = "sb_publishable_h6OPGkq8kd5c1wvqLlQ02g_VdQ9Vjw1";
const AUTH_KEY = "jarvis.auth.v1";

export type AuthSession = { access_token: string; refresh_token: string; expires_at?: number; user: { id: string; email?: string; user_metadata?: Record<string, unknown> } };

function headers(token?: string) {
  return { apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}`, "Content-Type": "application/json" };
}

export function saveSession(session: AuthSession) { localStorage.setItem(AUTH_KEY, JSON.stringify(session)); }
export function loadSession(): AuthSession | null { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null") as AuthSession | null; } catch { return null; } }
export function clearSession() { localStorage.removeItem(AUTH_KEY); }

export async function signIn(email: string, password: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: headers(), body: JSON.stringify({ email, password }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.msg || data.error_description || data.error || "Přihlášení se nepodařilo.");
  const session = { ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) } as AuthSession;
  saveSession(session); return session;
}

export async function signUp(email: string, password: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, { method: "POST", headers: headers(), body: JSON.stringify({ email, password }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.msg || data.error_description || data.error || "Registrace se nepodařila.");
  if (data.access_token) saveSession({ ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) } as AuthSession);
  return data as AuthSession & { confirmation_sent_at?: string };
}

export async function signOut() {
  const session = loadSession();
  if (session?.access_token) await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: headers(session.access_token) }).catch(() => undefined);
  clearSession();
}

export async function refreshSession(): Promise<AuthSession | null> {
  const session = loadSession();
  if (!session?.refresh_token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: "POST", headers: headers(), body: JSON.stringify({ refresh_token: session.refresh_token }) });
  if (!res.ok) { clearSession(); return null; }
  const data = await res.json();
  const next = { ...data, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in || 3600) } as AuthSession;
  saveSession(next); return next;
}

export async function ensureSession() {
  let session = loadSession();
  if (!session) return null;
  if (session.expires_at && session.expires_at < Math.floor(Date.now() / 1000) + 60) session = await refreshSession();
  return session;
}

export async function loadPrivateProfile(session: AuthSession) {
  const url = `${SUPABASE_URL}/rest/v1/jarvis_profiles?select=user_id,character_name,appearance,preferences&user_id=eq.${encodeURIComponent(session.user.id)}&limit=1`;
  const res = await fetch(url, { headers: headers(session.access_token) });
  if (!res.ok) throw new Error("Soukromý profil se nepodařilo načíst.");
  const rows = await res.json(); return rows[0] || null;
}

export async function savePrivateProfile(session: AuthSession, profile: { characterName: string; userName: string; memories: unknown[]; favoriteTopics: string[]; conversationStyle: string; appearance?: unknown }) {
  const payload = { user_id: session.user.id, character_name: profile.characterName, appearance: profile.appearance || {}, preferences: { userName: profile.userName, favoriteTopics: profile.favoriteTopics, conversationStyle: profile.conversationStyle } };
  const res = await fetch(`${SUPABASE_URL}/rest/v1/jarvis_profiles?on_conflict=user_id`, { method: "POST", headers: { ...headers(session.access_token), Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(payload) });
  if (!res.ok) throw new Error("Profil se nepodařilo uložit.");
}

export async function loadPrivateMemories(session: AuthSession) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/jarvis_memories?select=id,memory,created_at&user_id=eq.${encodeURIComponent(session.user.id)}&order=created_at.desc&limit=100`, { headers: headers(session.access_token) });
  if (!res.ok) throw new Error("Paměť se nepodařilo načíst.");
  return await res.json() as { id: string; memory: string; created_at: string }[];
}

export async function loadPrivateNotes(session: AuthSession) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/jarvis_notes?select=id,text,created_at&user_id=eq.${encodeURIComponent(session.user.id)}&order=created_at.asc&limit=200`, { headers: headers(session.access_token) });
  if (!res.ok) throw new Error("Poznámky se nepodařilo načíst.");
  return await res.json() as { id: string; text: string; created_at: string }[];
}

export async function replacePrivateNotes(session: AuthSession, notes: { id: string; text: string }[]) {
  const deleted = await fetch(`${SUPABASE_URL}/rest/v1/jarvis_notes?user_id=eq.${encodeURIComponent(session.user.id)}`, { method: "DELETE", headers: headers(session.access_token) });
  if (!deleted.ok) throw new Error("Poznámky se nepodařilo aktualizovat.");
  if (notes.length) {
    const inserted = await fetch(`${SUPABASE_URL}/rest/v1/jarvis_notes`, { method: "POST", headers: { ...headers(session.access_token), Prefer: "return=minimal" }, body: JSON.stringify(notes.map((n) => ({ user_id: session.user.id, text: n.text }))) });
    if (!inserted.ok) throw new Error("Poznámky se nepodařilo uložit.");
  }
}

export { SUPABASE_URL, SUPABASE_KEY };


export type PrivateStudioProject = {
  client_project_id: string;
  project_name: string;
  scene: unknown;
  updated_at: string;
};

export type StudioProjectSummary = {
  client_project_id: string;
  project_name: string;
  updated_at: string;
};

export async function listPrivateStudioProjects(session: AuthSession): Promise<StudioProjectSummary[]> {
  const query = new URLSearchParams({
    select: "client_project_id,project_name,updated_at",
    user_id: "eq." + session.user.id,
    order: "updated_at.desc",
    limit: "100",
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/room_studio_projects?${query.toString()}`, {
    headers: headers(session.access_token),
  });
  if (!response.ok) throw new Error("Seznam projektů se nepodařilo načíst.");
  return await response.json() as StudioProjectSummary[];
}

export async function loadPrivateStudioProject(
  session: AuthSession,
  projectId: string,
): Promise<PrivateStudioProject | null> {
  const query = new URLSearchParams({
    select: "client_project_id,project_name,scene,updated_at",
    client_project_id: "eq." + projectId,
    user_id: "eq." + session.user.id,
    limit: "1",
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/room_studio_projects?${query.toString()}`, {
    headers: headers(session.access_token),
  });
  if (!response.ok) throw new Error("Cloudový návrh se nepodařilo načíst.");
  const rows = await response.json() as PrivateStudioProject[];
  return rows[0] ?? null;
}

export async function savePrivateStudioProject(
  session: AuthSession,
  projectId: string,
  project: { projectName: string; scene: unknown },
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(projectId)) {
    throw new Error("Neplatný identifikátor projektu.");
  }
  const currentSession = await ensureSession();
  if (!currentSession || currentSession.user.id !== session.user.id) {
    throw new Error("Přihlášení vypršelo. Přihlas se prosím znovu.");
  }
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/room_studio_projects?on_conflict=user_id,client_project_id`,
    {
      method: "POST",
      headers: {
        ...headers(currentSession.access_token),
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        client_project_id: projectId,
        project_name: project.projectName.slice(0, 60) || "Můj pokoj",
        scene: project.scene,
        updated_at: new Date().toISOString(),
      }),
    },
  );
  if (!response.ok) throw new Error("Cloudový návrh se nepodařilo uložit.");
}

export async function deletePrivateStudioProject(session: AuthSession, projectId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(projectId)) {
    throw new Error("Neplatný identifikátor projektu.");
  }
  const currentSession = await ensureSession();
  if (!currentSession || currentSession.user.id !== session.user.id) {
    throw new Error("Přihlášení vypršelo. Přihlas se prosím znovu.");
  }
  const query = new URLSearchParams({
    client_project_id: "eq." + projectId,
    user_id: "eq." + session.user.id,
  });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/room_studio_projects?${query.toString()}`, {
    method: "DELETE",
    headers: { ...headers(currentSession.access_token), Prefer: "return=minimal" },
  });
  if (!response.ok) throw new Error("Projekt se nepodařilo odstranit.");
}

const STUDIO_MODELS_BUCKET = "room-studio-models";

function encodeStoragePath(path: string) {
  return path.split("/").map(segment => encodeURIComponent(segment)).join("/");
}

function validateStudioAssetPath(path: string, ownerId: string) {
  return path.length <= 160
    && path.startsWith(ownerId + "/")
    && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.glb$/i.test(path);
}

export async function uploadPrivateStudioAsset(
  session: AuthSession,
  path: string,
  file: File,
): Promise<void> {
  if (!validateStudioAssetPath(path, session.user.id)) {
    throw new Error("Neplatná cesta 3D modelu.");
  }
  if (file.size < 12 || file.size > 10 * 1024 * 1024) {
    throw new Error("3D model musí mít velikost do 10 MB.");
  }
  const currentSession = await ensureSession();
  if (!currentSession || currentSession.user.id !== session.user.id) {
    throw new Error("Přihlášení vypršelo. Přihlas se prosím znovu.");
  }
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${STUDIO_MODELS_BUCKET}/${encodeStoragePath(path)}`,
    {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + currentSession.access_token,
        "Content-Type": "model/gltf-binary",
        "x-upsert": "false",
      },
      body: file,
    },
  );
  if (!response.ok) throw new Error("Soukromé uložení 3D modelu se nepodařilo.");
}

export async function loadPrivateStudioAsset(session: AuthSession, path: string): Promise<ArrayBuffer> {
  if (!validateStudioAssetPath(path, session.user.id)) {
    throw new Error("Neplatná cesta 3D modelu.");
  }
  const currentSession = await ensureSession();
  if (!currentSession || currentSession.user.id !== session.user.id) {
    throw new Error("Přihlášení vypršelo. Přihlas se prosím znovu.");
  }
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/authenticated/${STUDIO_MODELS_BUCKET}/${encodeStoragePath(path)}`,
    {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + currentSession.access_token,
      },
    },
  );
  if (!response.ok) throw new Error("3D model se nepodařilo načíst z privátního úložiště.");
  return await response.arrayBuffer();
}

export async function deletePrivateStudioAsset(session: AuthSession, path: string): Promise<void> {
  if (!validateStudioAssetPath(path, session.user.id)) {
    throw new Error("Neplatná cesta 3D modelu.");
  }
  const currentSession = await ensureSession();
  if (!currentSession || currentSession.user.id !== session.user.id) {
    throw new Error("Přihlášení vypršelo. Přihlas se prosím znovu.");
  }
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${STUDIO_MODELS_BUCKET}`, {
    method: "DELETE",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: "Bearer " + currentSession.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prefixes: [path] }),
  });
  if (!response.ok) throw new Error("3D model se nepodařilo odstranit z úložiště.");
}
