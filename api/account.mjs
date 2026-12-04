import {
  CAMPAIGN_GEAR_SLOTS, RESERVED_ADMIN, createAccount, isPassword, issueSession, listPlayers, makeAccount,
  passwordDigest, readAccount, sessionHash, sessionPattern, stateFor, updateAccount,
  usernamePattern, validSession, verifyPassword,
} from "../server/account.mjs";

const ORIGINS = new Set([
  "https://tunggg.ggff.net",
  "https://element-armor-game.vercel.app",
  "capacitor://localhost",
]);
const DEFAULT_ERROR = "Dịch vụ tài khoản đang bận. Vui lòng thử lại.";
const LOGIN_ERROR = "Tên tài khoản hoặc mật khẩu không đúng.";
const MAX_SAVE_BYTES = 96 * 1024;
const MINUTE = 60_000;
const limits = new Map();

class AccountError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const refuse = (status, message, details) => { throw new AccountError(status, message, details); };
const normalizeName = (name) => typeof name === "string" ? name.trim().toLowerCase() : "";

function checkRate(key, limit, windowMs) {
  const now = Date.now();
  if (limits.size > 2048) {
    for (const [id, entry] of limits) if (entry.until <= now) limits.delete(id);
    if (limits.size > 2048) refuse(429, "Vui lòng chờ trước khi thử lại.");
  }
  let entry = limits.get(key);
  if (!entry || entry.until <= now) {
    entry = { count: 0, until: now + windowMs };
    limits.set(key, entry);
  }
  if (++entry.count > limit) refuse(429, "Bạn đã thử quá nhiều lần. Hãy đợi một lát.");
}

function parseBody(req) {
  const raw = req.body;
  try {
    const body = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.action !== "string") throw new Error();
    return body;
  } catch {
    refuse(400, "Yêu cầu không hợp lệ.");
  }
}

function validateProgress(progress) {
  if (!progress || typeof progress !== "object" || Array.isArray(progress) || progress.v !== 1
    || !Number.isSafeInteger(progress.coins) || progress.coins < 0 || progress.coins > 99_999_999) {
    refuse(400, "Bản lưu không hợp lệ.");
  }
  if (Buffer.byteLength(JSON.stringify(progress)) > MAX_SAVE_BYTES) refuse(413, "Bản lưu quá lớn.");
}

async function authenticate(req) {
  const token = typeof req.headers.authorization === "string" ? req.headers.authorization.replace(/^Bearer /, "") : "";
  const match = sessionPattern.exec(token);
  if (!match) refuse(401, "Hãy đăng nhập lại.");
  const entry = await readAccount(match[1]);
  if (!entry || !validSession(entry.account, token)) refuse(401, "Phiên đăng nhập đã hết hạn hoặc bị thu hồi.");
  return { entry, token };
}

async function signUp(body, ip) {
  checkRate(`register:${ip}`, 5, 15 * MINUTE);
  const username = normalizeName(body.username);
  if (!usernamePattern.test(username) || username === RESERVED_ADMIN || username === "admin") {
    refuse(400, "Tên tài khoản phải có 3–24 ký tự a–z, 0–9 hoặc dấu gạch dưới.");
  }
  if (!isPassword(body.password)) refuse(400, "Mật khẩu cần ít nhất 10 ký tự và tối đa 96 byte.");
  if (await readAccount(username)) refuse(409, "Tên tài khoản đã được dùng.");
  if (body.progress != null) validateProgress(body.progress);
  const account = await makeAccount(username, body.password);
  if (body.progress) {
    account.progress = body.progress;
    account.revision = 1;
  }
  const token = issueSession(account);
  try {
    await createAccount(account);
  } catch (error) {
    if (await readAccount(username)) refuse(409, "Tên tài khoản đã được dùng.");
    throw error;
  }
  return { ...stateFor(account), token };
}

async function signIn(body, ip) {
  const login = normalizeName(body.username);
  const username = login === "admin" ? RESERVED_ADMIN : login;
  checkRate(`login-ip:${ip}`, 18, MINUTE);
  if (!usernamePattern.test(username) || !isPassword(body.password)) refuse(401, LOGIN_ERROR);
  const entry = await readAccount(username);
  const account = entry?.account;
  if (account?.lockedUntil > Date.now()) refuse(429, "Đăng nhập đang tạm khóa. Hãy thử lại sau vài phút.");
  const matches = await verifyPassword(body.password, account?.credential);
  if (!account || !account.enabled || !matches) {
    if (account?.enabled && !matches) {
      account.failures = (account.failures || 0) + 1;
      if (account.failures >= 7) {
        account.failures = 0;
        account.lockedUntil = Date.now() + 3 * MINUTE;
      }
      await updateAccount(entry, account);
    }
    refuse(401, LOGIN_ERROR);
  }
  account.failures = 0;
  account.lockedUntil = 0;
  const token = issueSession(account);
  if (!await updateAccount(entry, account)) refuse(409, "Có lần đăng nhập khác vừa diễn ra. Hãy thử lại.");
  return { ...stateFor(account), token };
}

async function editProfile(entry, body) {
  if (typeof body.displayName !== "string" || typeof body.bio !== "string") refuse(400, "Hồ sơ không hợp lệ.");
  const displayName = body.displayName.trim().replace(/\s+/g, " ");
  const bio = body.bio.trim();
  if (displayName.length > 32 || bio.length > 160 || /[\x00-\x08\x0B-\x1F\x7F]/.test(bio)) {
    refuse(400, "Tên hiển thị tối đa 32 ký tự, giới thiệu tối đa 160 ký tự.");
  }
  const next = { ...entry.account, profile: { displayName, bio } };
  if (!await updateAccount(entry, next)) refuse(409, "Hồ sơ vừa thay đổi. Hãy thử lại.");
  return stateFor(next);
}

async function saveProfile(entry, body) {
  validateProgress(body.progress);
  const account = entry.account;
  if (!Number.isSafeInteger(body.revision) || body.revision !== account.revision) {
    refuse(409, "Có một bản lưu mới trên thiết bị khác.", { state: stateFor(account) });
  }
  const progress = { ...body.progress };
  if (account.progress?.campaignBossRewards && !Object.hasOwn(progress, "campaignBossRewards")) {
    progress.campaignBossRewards = account.progress.campaignBossRewards;
  }
  const storedGear = account.progress?.equipment;
  if (storedGear?.materials && !progress.equipment?.materials) {
    // Older clients can still save their run without erasing loot they cannot display.
    const incomingGear = progress.equipment ?? {};
    const owned = { ...storedGear.owned, ...incomingGear.owned };
    const equipped = { ...incomingGear.equipped };
    for (const [slot, item] of Object.entries(storedGear.equipped ?? {})) {
      if (!incomingGear.owned?.[item] && !equipped[slot]) equipped[slot] = item;
    }
    progress.equipment = { ...storedGear, ...incomingGear, owned, equipped, rarity: storedGear.rarity, materials: storedGear.materials };
  } else if (storedGear?.materials && Object.hasOwn(storedGear.materials, "ember")
    && !Object.hasOwn(progress.equipment.materials, "ember")) {
    const incomingGear = progress.equipment;
    const owned = { ...incomingGear.owned };
    const rarity = { ...incomingGear.rarity };
    const equipped = { ...incomingGear.equipped };
    const materials = { ...incomingGear.materials };
    for (const key of ["ember", "phase", "star"]) materials[key] = storedGear.materials[key] ?? 0;
    for (const [slot, id] of Object.entries({ weapon: "forge_legend", armor: "rift_legend", module: "orbit_legend" })) {
      if (!storedGear.owned?.[id]) continue;
      owned[id] = storedGear.owned[id];
      rarity[id] = "legendary";
      if (!equipped[slot] && storedGear.equipped?.[slot] === id) equipped[slot] = id;
    }
    progress.equipment = { ...incomingGear, owned, rarity, equipped, materials };
  }
  if (storedGear?.resonance && progress.equipment && !Object.hasOwn(body.progress.equipment ?? {}, "resonance")) {
    // Keep attunements when a player saves from a client released before they existed.
    const resonance = {};
    for (const id of ["forge_legend", "rift_legend", "orbit_legend"]) {
      const rank = storedGear.resonance[id];
      if (progress.equipment.owned?.[id] && (rank === 1 || rank === 2)) resonance[id] = rank;
    }
    progress.equipment = { ...progress.equipment, resonance };
  }
  if (Object.hasOwn(storedGear?.materials ?? {}, "neon-warden")
    && !Object.hasOwn(body.progress.equipment?.materials ?? {}, "neon-warden")) {
    const current = progress.equipment;
    const materials = { ...current.materials };
    const owned = { ...current.owned };
    const rarity = { ...current.rarity };
    const equipped = { ...current.equipped };
    const resonance = { ...current.resonance };
    for (const [boss, slot] of Object.entries(CAMPAIGN_GEAR_SLOTS)) {
      materials[boss] = storedGear.materials[boss] ?? 0;
      const id = `campaign_${boss}`;
      if (!storedGear.owned?.[id]) continue;
      owned[id] = storedGear.owned[id];
      rarity[id] = "legendary";
      if (!equipped[slot] && storedGear.equipped?.[slot] === id) equipped[slot] = id;
      const rank = storedGear.resonance?.[id];
      if (rank === 1 || rank === 2) resonance[id] = rank;
    }
    progress.equipment = { ...current, materials, owned, rarity, equipped, resonance };
  }
  const next = { ...account, revision: account.revision + 1, progress };
  if (!await updateAccount(entry, next)) {
    const latest = await readAccount(account.username);
    refuse(409, "Dữ liệu tài khoản vừa thay đổi. Hãy thử lại.", { state: stateFor((latest ?? entry).account) });
  }
  return stateFor(next);
}

async function changePassword(entry, body) {
  if (!isPassword(body.password)) refuse(400, "Mật khẩu mới cần ít nhất 10 ký tự và tối đa 96 byte.");
  if (!isPassword(body.currentPassword) || !await verifyPassword(body.currentPassword, entry.account.credential)) {
    refuse(401, "Mật khẩu hiện tại không đúng.");
  }
  const account = { ...entry.account, credential: await passwordDigest(body.password), sessions: [] };
  const token = issueSession(account);
  if (!await updateAccount(entry, account)) refuse(409, "Tài khoản vừa thay đổi. Hãy thử lại.");
  return { ...stateFor(account), token };
}

async function managePlayer(body) {
  const username = normalizeName(body.username);
  if (!usernamePattern.test(username) || typeof body.enabled !== "boolean") refuse(400, "Yêu cầu không hợp lệ.");
  const target = await readAccount(username);
  if (!target) refuse(404, "Không tìm thấy người chơi.");
  if (target.account.role === "admin") refuse(403, "Chỉ có thể đổi trạng thái tài khoản người chơi.");
  const next = { ...target.account, enabled: body.enabled, sessions: [] };
  if (!await updateAccount(target, next)) refuse(409, "Tài khoản vừa thay đổi. Hãy thử lại.");
  return { ok: true };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const origin = req.headers.origin;
  if (origin && !ORIGINS.has(origin)) return res.status(403).json({ message: "Nguồn yêu cầu không được phép." });
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ message: "Dùng POST để truy cập tài khoản." });
  try {
    const body = parseBody(req);
    const ip = String(req.headers["x-real-ip"] || req.socket?.remoteAddress || "unknown");
    if (body.action === "register") return res.json(await signUp(body, ip));
    if (body.action === "login") return res.json(await signIn(body, ip));
    const { entry, token } = await authenticate(req);
    const account = entry.account;
    switch (body.action) {
      case "restore": return res.json(stateFor(account));
      case "save": return res.json(await saveProfile(entry, body));
      case "profile":
        checkRate(`profile:${account.username}`, 12, MINUTE);
        return res.json(await editProfile(entry, body));
      case "password":
        checkRate(`password:${ip}:${account.username}`, 7, 3 * MINUTE);
        return res.json(await changePassword(entry, body));
      case "logout": {
        const sessions = account.sessions.filter((session) => session.id !== sessionHash(token));
        if (!await updateAccount(entry, { ...account, sessions })) refuse(409, "Phiên vừa thay đổi. Hãy thử lại.");
        return res.json({ ok: true });
      }
      case "players":
      case "player-status":
        if (account.role !== "admin") refuse(403, "Bạn cần quyền quản trị.");
        if (body.action === "players") return res.json(await listPlayers(typeof body.cursor === "string" ? body.cursor : undefined));
        return res.json(await managePlayer(body));
      default: refuse(400, "Yêu cầu không được hỗ trợ.");
    }
  } catch (error) {
    if (error instanceof AccountError) return res.status(error.status).json({ message: error.message, ...error.details });
    console.error("Account request failed", error?.name ?? "UnknownError");
    return res.status(503).json({ message: DEFAULT_ERROR });
  }
}
