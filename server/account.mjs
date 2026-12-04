import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { BlobNotFoundError, BlobPreconditionFailedError, get, list, put } from "@vercel/blob";

const stretch = promisify(scrypt);
const KDF = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const PREFIX = "hqg/accounts/v1/";
const PRIVATE = { access: "private" };
const DUMMY = { salt: Buffer.alloc(16).toString("hex"), hash: Buffer.alloc(64).toString("hex") };
const ONE_WEEK = 7 * 24 * 60 * 60 * 1000;

export const RESERVED_ADMIN = "hqg_admin";
export const usernamePattern = /^[a-z0-9_]{3,24}$/;
export const sessionPattern = /^([a-z0-9_]{3,24})\.([a-zA-Z0-9_-]{43})$/;
export const isPassword = (value) => typeof value === "string" && value.length >= 10 && Buffer.byteLength(value) <= 96;
const pathname = (name) => `${PREFIX}${name}.json`;

export async function passwordDigest(password, salt = randomBytes(16).toString("hex")) {
  const hash = await stretch(password, Buffer.from(salt, "hex"), 64, KDF);
  return { salt, hash: hash.toString("hex") };
}

export async function verifyPassword(password, credential = DUMMY) {
  const { hash } = await passwordDigest(password, credential.salt);
  return timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(credential.hash, "hex"));
}

export async function makeAccount(username, password, role = "player") {
  return {
    username, role, credential: await passwordDigest(password), enabled: true,
    createdAt: new Date().toISOString(), revision: 0, progress: null,
    sessions: [], failures: 0, lockedUntil: 0,
  };
}

const ADMIN_HEROES = ["nova_blade", "crimson_flare", "volt_sentinel", "emerald_phantom", "obsidian_warden", "cryo_archon", "void_reaper"];
export const CAMPAIGN_GEAR_SLOTS = {
  "neon-warden": "weapon",
  "aegis-prime": "armor",
  "abyssal-colossus": "weapon",
  "orbit-warden": "module",
  "archon-zero": "module",
};
const CAMPAIGN_GEAR = Object.keys(CAMPAIGN_GEAR_SLOTS).map((boss) => `campaign_${boss}`);
const ADMIN_GEAR = ["forge_blade", "forge_plate", "forge_module", "rift_blade", "rift_plate", "rift_module",
  "orbit_blade", "orbit_plate", "orbit_module", "forge_legend", "rift_legend", "orbit_legend", ...CAMPAIGN_GEAR];

function adminProgress(progress) {
  const equipment = progress?.equipment;
  return {
    ...progress, v: 1, coins: 99_999_999, rosterVersion: 1, campaignClears: 5, unlocks: ADMIN_HEROES,
    heroBossWins: Object.fromEntries(ADMIN_HEROES.map((id) => [id, Math.max(3, progress?.heroBossWins?.[id] ?? 0)])),
    equipment: {
      ...equipment,
      owned: Object.fromEntries(ADMIN_GEAR.map((id) => [id, 3])),
      rarity: Object.fromEntries(ADMIN_GEAR.map((id) => [id, "legendary"])),
      resonance: { forge_legend: 2, rift_legend: 2, orbit_legend: 2, ...Object.fromEntries(CAMPAIGN_GEAR.map((id) => [id, 2])) },
      materials: { alloy: 999, prism: 999, ember: 999, phase: 999, star: 999,
        ...Object.fromEntries(Object.keys(CAMPAIGN_GEAR_SLOTS).map((id) => [id, 999])) },
    },
  };
}

export function stateFor(account) {
  return {
    user: { username: account.username, role: account.role, displayName: account.profile?.displayName ?? "",
      bio: account.profile?.bio ?? "", createdAt: account.createdAt },
    revision: account.revision, progress: account.role === "admin" ? adminProgress(account.progress) : account.progress,
  };
}

export async function readAccount(username) {
  if (!usernamePattern.test(username)) return null;
  try {
    const found = await get(pathname(username), { ...PRIVATE, useCache: false });
    if (!found || found.statusCode !== 200) return null;
    // Private reads may return a weak CDN ETag for the same Blob version.
    const etag = found.blob.etag.replace(/^W\//, "");
    return { account: await new Response(found.stream).json(), etag };
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

export async function createAccount(account) {
  await put(pathname(account.username), JSON.stringify(account), {
    ...PRIVATE, addRandomSuffix: false, allowOverwrite: false, contentType: "application/json",
  });
}

export async function updateAccount(entry, account) {
  if (!entry.etag) throw new Error("Missing record version");
  try {
    await put(pathname(account.username), JSON.stringify(account), {
      ...PRIVATE, addRandomSuffix: false, allowOverwrite: true, ifMatch: entry.etag, contentType: "application/json",
    });
    return true;
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) return false;
    throw error;
  }
}

export const sessionHash = (token) => createHash("sha256").update(token).digest("hex");

export function issueSession(account) {
  const token = `${account.username}.${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  account.sessions = [...account.sessions.filter((session) => session.until > now).slice(-5), {
    id: sessionHash(token), until: now + ONE_WEEK,
  }];
  return token;
}

export function validSession(account, token) {
  return account?.enabled && account.sessions.some((session) => session.id === sessionHash(token) && session.until > Date.now());
}

export async function listPlayers(cursor) {
  const result = await list({ prefix: PREFIX, limit: 16, cursor });
  const users = await Promise.all(result.blobs.map((blob) =>
    readAccount(blob.pathname.slice(PREFIX.length, -5))));
  return {
    cursor: result.hasMore ? result.cursor : undefined,
    users: users.filter(Boolean).map(({ account }) => ({
      username: account.username, role: account.role, enabled: account.enabled, createdAt: account.createdAt,
    })),
  };
}
