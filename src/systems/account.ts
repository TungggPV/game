import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { loadProgress, onProgressSaved, setProgressProfile, type Progress } from "./progress";

export type PlayerIdentity = { username: string; role: "player" | "admin"; displayName?: string; bio?: string; createdAt?: string };
export type ManagedPlayer = PlayerIdentity & { enabled: boolean; createdAt: string };
type CloudState = { user: PlayerIdentity; revision: number; progress: Progress | null };
type AuthState = CloudState & { token: string };
type Session = { user: PlayerIdentity; token: string; revision: number };
type SyncStatus = "guest" | "checking" | "saved" | "pending" | "offline" | "conflict";

const API = "https://element-armor-game.vercel.app/api/account";
const SESSION_KEY = "element-armor.account.v1";
const ACCOUNT_EVENT = "element-armor-account";
const pendingKey = (username: string) => `${SESSION_KEY}.pending.${username}`;

let session: Session | undefined;
let verified = false;
let status: SyncStatus = "guest";
let conflict: CloudState | undefined;
let generation = 0;
let writeRetries = 0;
let scheduled: number | undefined;
let inflight: Promise<void> | undefined;

class RequestError extends Error {
  constructor(message: string, readonly code: number, readonly cloud?: CloudState) {
    super(message);
  }
}

function storedPending(username: string) {
  try {
    const raw = localStorage.getItem(pendingKey(username));
    return raw !== null && /^\d+$/.test(raw) ? Number(raw) : undefined;
  } catch {
    return undefined;
  }
}

function setPending(s: Session, pending: boolean) {
  try {
    if (pending) localStorage.setItem(pendingKey(s.user.username), String(s.revision));
    else localStorage.removeItem(pendingKey(s.user.username));
  } catch {}
}

function persist() {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

function notify(next: SyncStatus) {
  status = next;
  document.dispatchEvent(new Event(ACCOUNT_EVENT));
}

export function onAccountChanged(listener: () => void) {
  document.addEventListener(ACCOUNT_EVENT, listener);
}

export function accountView() {
  return { user: session?.user, verified, status, conflict: !!conflict };
}

async function request<T>(action: string, payload: Record<string, unknown> = {}, token?: string): Promise<T> {
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const data = { action, ...payload };
  const read = (status: number, result: { message?: string; state?: CloudState } | null) => {
    if (status < 200 || status >= 300 || !result) {
      throw new RequestError(result?.message || "Không kết nối được máy chủ tài khoản.", status, result?.state);
    }
    return result as T;
  };
  try {
    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.post({
        url: API, headers, data, responseType: "json", connectTimeout: 12_000, readTimeout: 12_000, disableRedirects: true,
      });
      return read(response.status, response.data);
    }
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetch(API, {
        method: "POST", credentials: "omit", redirect: "error", headers, body: JSON.stringify(data), signal: controller.signal,
      });
      return read(response.status, await response.json().catch(() => null));
    } finally {
      window.clearTimeout(timeout);
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("Không kết nối được máy chủ tài khoản. Kiểm tra Internet rồi thử lại.", 0);
  }
}

function adopt(remote: CloudState, token: string) {
  writeRetries = 0;
  const pending = storedPending(remote.user.username);
  session = { user: remote.user, revision: pending ?? remote.revision, token };
  verified = true;
  persist();
  if (pending === undefined) {
    conflict = undefined;
    setProgressProfile(remote.user.username, remote.progress);
    notify("saved");
  } else {
    const local = setProgressProfile(remote.user.username);
    if (remote.user.role === "admin" && remote.progress) {
      const { coins, campaignClears, unlocks, heroBossWins, equipment } = remote.progress;
      setProgressProfile(remote.user.username, {
        ...local, coins, campaignClears, unlocks, heroBossWins,
        equipment: { ...equipment, equipped: local.equipment.equipped, supplyDate: local.equipment.supplyDate },
      });
    }
    conflict = remote.revision === pending ? undefined : remote;
    notify(conflict ? "conflict" : "pending");
    if (!conflict) queueSync();
  }
}

function forget() {
  window.clearTimeout(scheduled);
  session = undefined;
  verified = false;
  conflict = undefined;
  persist();
  setProgressProfile();
  notify("guest");
}

export function initializeAccount() {
  onProgressSaved(() => {
    if (!session) return;
    generation += 1;
    writeRetries = 0;
    setPending(session, true);
    if (!conflict) {
      notify("pending");
      queueSync();
    }
  });
  window.addEventListener("online", () => queueSync());
  window.addEventListener("focus", () => queueSync());
  try {
    const value = JSON.parse(localStorage.getItem(SESSION_KEY) || "null") as Session | null;
    if (value && /^[a-z0-9_]{3,24}$/.test(value.user?.username) && typeof value.token === "string") {
      session = value;
      setProgressProfile(session.user.username);
      notify("checking");
      void restore(value);
    }
  } catch {}
}

async function restore(current: Session) {
  try {
    const remote = await request<CloudState>("restore", {}, current.token);
    if (session === current) adopt(remote, current.token);
  } catch (error) {
    if (session !== current) return;
    if (error instanceof RequestError && error.code === 401) forget();
    else notify("offline");
  }
}

export async function retryAccountSession() {
  if (!session || verified) return;
  notify("checking");
  await restore(session);
}

export async function authenticateAccount(action: "login" | "register", username: string, password: string) {
  const payload = action === "register" ? { username, password, progress: loadProgress() } : { username, password };
  const remote = await request<AuthState>(action, payload);
  adopt(remote, remote.token);
}

export async function updatePlayerProfile(displayName: string, bio: string) {
  const current = session;
  if (!current || !verified) return;
  const result = await request<CloudState>("profile", { displayName, bio }, current.token);
  if (session !== current) return;
  current.user = result.user;
  persist();
}

function queueSync(delay = 950) {
  window.clearTimeout(scheduled);
  if (!session || !verified || conflict || storedPending(session.user.username) === undefined) return;
  scheduled = window.setTimeout(() => { void syncProgress(); }, delay);
}

export function syncProgress() {
  if (inflight) return inflight;
  const current = session;
  if (!current || conflict || storedPending(current.user.username) === undefined) return Promise.resolve();
  const sent = generation;
  const revision = current.revision;
  inflight = request<CloudState>("save", { revision, progress: loadProgress() }, current.token)
    .then((remote) => {
      if (session !== current) return;
      current.revision = remote.revision;
      writeRetries = 0;
      persist();
      setPending(current, sent !== generation);
      notify(sent === generation ? "saved" : "pending");
      if (sent !== generation) queueSync();
    })
    .catch((error: unknown) => {
      if (session !== current) return;
      if (error instanceof RequestError && error.code === 401) {
        forget();
      } else if (error instanceof RequestError && error.code === 409 && error.cloud) {
        if (error.cloud.revision === revision) {
          if (writeRetries >= 2) notify("offline");
          else {
            writeRetries += 1;
            notify("pending");
            queueSync(950 * writeRetries);
          }
        } else {
          conflict = error.cloud;
          notify("conflict");
        }
      } else notify("offline");
    })
    .finally(() => { inflight = undefined; });
  return inflight;
}

export function resolveSaveConflict(choice: "cloud" | "local") {
  if (!session || !conflict) return;
  const remote = conflict;
  conflict = undefined;
  session.revision = remote.revision;
  persist();
  if (choice === "cloud") {
    setPending(session, false);
    setProgressProfile(session.user.username, remote.progress);
    notify("saved");
  } else {
    setPending(session, true);
    notify("pending");
    queueSync();
  }
}

export async function signOut() {
  await syncProgress();
  const current = session;
  if (!current) return;
  try {
    await request("logout", {}, current.token);
  } finally {
    if (session === current) forget();
  }
}

export async function updatePassword(currentPassword: string, password: string) {
  if (!session) return;
  const current = session;
  const result = await request<AuthState>("password", { currentPassword, password }, current.token);
  if (session !== current) return;
  current.token = result.token;
  persist();
}

export function getPlayers(cursor?: string) {
  return request<{ users: ManagedPlayer[]; cursor?: string }>("players", { cursor }, session?.token);
}

export function setPlayerStatus(username: string, enabled: boolean) {
  return request("player-status", { username, enabled }, session?.token);
}
