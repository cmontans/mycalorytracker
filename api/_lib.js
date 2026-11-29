// Utilidades compartidas para las funciones serverless de Vercel.
// Variables de entorno:
//   - APP_PASSWORD (obligatoria)
//   - ANTHROPIC_API_KEY (obligatoria para /api/analyze)
//   - UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
//     (o KV_REST_API_URL + KV_REST_API_TOKEN) para persistencia en la nube.

const STORAGE_KEY = "mycalorytracker:v1";

const DEFAULT_SETTINGS = {
  kcalDefault: 2500,
  kcalWed: 2800,
  kcalSun: 2900,
  proteinGoal: 140,
  proteinMin: 115,
  targetKgPerWeek: 0.25,
};

function defaultState() {
  return {
    version: 1,
    updatedAt: 0,
    settings: { ...DEFAULT_SETTINGS },
    mealsByDate: {},
    weights: {},
  };
}

function checkAuth(req, res) {
  const expected = (process.env.APP_PASSWORD || "").trim();
  const received = String(req.headers["x-app-key"] || "").trim();
  if (!expected || received !== expected) {
    res.status(401).json({ error: "unauthorized" });
    return false;
  }
  return true;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === "string") {
    return req.body ? JSON.parse(req.body) : {};
  }
  if (Buffer.isBuffer(req.body)) {
    const str = req.body.toString("utf8");
    return str ? JSON.parse(str) : {};
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim().replace(/\/+$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  if (!url || !token) return null;
  return { url, token };
}

async function redisCommand(command) {
  const cfg = getRedisConfig();
  if (!cfg) {
    const err = new Error("storage_not_configured");
    err.code = "STORAGE_NOT_CONFIGURED";
    throw err;
  }
  const r = await fetch(cfg.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${cfg.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(command),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || (data && data.error)) {
    throw new Error((data && data.error) || `Redis HTTP ${r.status}`);
  }
  return data ? data.result : null;
}

function sanitizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  if (raw.settings && typeof raw.settings === "object") {
    base.settings = {
      kcalDefault: clampNum(raw.settings.kcalDefault, 800, 10000, DEFAULT_SETTINGS.kcalDefault),
      kcalWed: clampNum(raw.settings.kcalWed, 800, 10000, DEFAULT_SETTINGS.kcalWed),
      kcalSun: clampNum(raw.settings.kcalSun, 800, 10000, DEFAULT_SETTINGS.kcalSun),
      proteinGoal: clampNum(raw.settings.proteinGoal, 30, 500, DEFAULT_SETTINGS.proteinGoal),
      proteinMin: clampNum(raw.settings.proteinMin, 20, 500, DEFAULT_SETTINGS.proteinMin),
      targetKgPerWeek: clampFloat(raw.settings.targetKgPerWeek, -2, 2, DEFAULT_SETTINGS.targetKgPerWeek),
    };
  }
  if (raw.mealsByDate && typeof raw.mealsByDate === "object") {
    for (const [date, list] of Object.entries(raw.mealsByDate)) {
      if (!isValidDate(date) || !Array.isArray(list)) continue;
      const clean = list
        .map(sanitizeMeal)
        .filter(Boolean)
        .slice(0, 50);
      if (clean.length) base.mealsByDate[date] = clean;
    }
  }
  if (raw.weights && typeof raw.weights === "object") {
    for (const [date, entry] of Object.entries(raw.weights)) {
      if (!isValidDate(date)) continue;
      const w = sanitizeWeight(entry);
      if (w) base.weights[date] = w;
    }
  }
  base.updatedAt = typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now();
  return base;
}

function isValidDate(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function clampNum(v, min, max, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function clampFloat(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : fallback;
}

function sanitizeMeal(m) {
  if (!m || typeof m !== "object") return null;
  const k = Math.round(Number(m.k));
  const p = Math.round(Number(m.p));
  if (!Number.isFinite(k) || !Number.isFinite(p) || k < 0 || k > 15000 || p < 0 || p > 1000) return null;
  return {
    id: typeof m.id === "string" && m.id ? m.id.slice(0, 40) : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    n: String(m.n || "Comida").trim().slice(0, 80) || "Comida",
    k,
    p,
    t: String(m.t || "").trim().slice(0, 160),
    ts: typeof m.ts === "number" ? m.ts : Date.now(),
  };
}

function sanitizeWeight(entry) {
  if (typeof entry === "number") {
    entry = { kg: entry };
  }
  if (!entry || typeof entry !== "object") return null;
  const kg = Math.round(Number(entry.kg) * 100) / 100;
  if (!Number.isFinite(kg) || kg < 20 || kg > 350) return null;
  return {
    kg,
    note: String(entry.note || "").trim().slice(0, 140),
    ts: typeof entry.ts === "number" ? entry.ts : Date.now(),
  };
}

async function loadState() {
  const raw = await redisCommand(["GET", STORAGE_KEY]);
  if (!raw) return defaultState();
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  return sanitizeState(parsed);
}

async function saveState(state) {
  const clean = sanitizeState(state);
  clean.updatedAt = Date.now();
  await redisCommand(["SET", STORAGE_KEY, JSON.stringify(clean)]);
  return clean;
}

module.exports = {
  DEFAULT_SETTINGS,
  defaultState,
  checkAuth,
  readJsonBody,
  getRedisConfig,
  redisCommand,
  sanitizeState,
  sanitizeMeal,
  sanitizeWeight,
  isValidDate,
  loadState,
  saveState,
};
