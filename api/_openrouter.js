const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || "openrouter/free";
const COOLDOWN_MS = 5 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 25;
const UPSTREAM_TIMEOUT_MS = 25000;

const globalState = globalThis.__kibaAiState || {
  cooldowns: new Map(),
  ipBuckets: new Map()
};
globalThis.__kibaAiState = globalState;

export function getConfiguredKeys() {
  const raw = [
    process.env.OPENROUTER_API_KEY_PRIMARY,
    process.env.OPENROUTER_API_KEY_BACKUP,
    ...(process.env.OPENROUTER_API_KEYS || "").split(",")
  ]
    .map((k) => (k || "").trim())
    .filter(Boolean);
  return [...new Set(raw)];
}

export function getModelName() {
  return DEFAULT_MODEL;
}

export function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

export function checkRateLimit(ip) {
  const now = Date.now();
  const entry = globalState.ipBuckets.get(ip) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }
  entry.count += 1;
  globalState.ipBuckets.set(ip, entry);
  return entry.count <= RATE_LIMIT_MAX_REQ;
}

export function isOriginAllowed(req) {
  const allowedList = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (allowedList.length === 0) return true;
  const origin = req.headers.origin;
  if (!origin) return false;
  return allowedList.includes(origin);
}

export function getCoolingCount() {
  const now = Date.now();
  const keys = getConfiguredKeys();
  let cooling = 0;
  for (const key of keys) {
    if ((globalState.cooldowns.get(key) || 0) > now) cooling += 1;
  }
  return cooling;
}

function getAvailableKeys(keys) {
  const now = Date.now();
  const active = [];
  const cooling = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const until = globalState.cooldowns.get(key) || 0;
    if (until <= now) {
      globalState.cooldowns.delete(key);
      active.push({ index: i + 1, key });
    } else {
      cooling.push({ index: i + 1, key, until });
    }
  }
  if (active.length === 0 && cooling.length > 0) {
    cooling.sort((a, b) => a.until - b.until);
    active.push({ index: cooling[0].index, key: cooling[0].key });
  }
  return active;
}

function isQuotaOrRateLimitError(status, message = "") {
  if (status === 402 || status === 429) return true;
  const msg = String(message).toLowerCase();
  return (
    msg.includes("rate limit") ||
    msg.includes("quota") ||
    msg.includes("credits") ||
    msg.includes("insufficient") ||
    msg.includes("limit exceeded")
  );
}

export function sanitizeMessages(rawMessages) {
  if (!Array.isArray(rawMessages)) return [];
  return rawMessages
    .slice(-12)
    .filter((m) => m && (m.role === "user" || m.role === "assistant" || m.role === "system") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
}

export async function callOpenRouterWithFailover(messages, origin) {
  const keys = getConfiguredKeys();
  if (keys.length === 0) {
    return { ok: false, status: 500, error: "Server belum dikonfigurasi dengan API key OpenRouter." };
  }

  const candidates = getAvailableKeys(keys);
  let lastError = "Semua API key gagal merespons.";
  let lastStatus = 502;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const upstream = await fetch(OPENROUTER_URL, {
        method: "POST",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        headers: {
          Authorization: "Bearer " + candidate.key,
          "Content-Type": "application/json",
          "HTTP-Referer": origin || "https://vercel.app",
          "X-Title": "KibaAI Biography"
        },
        body: JSON.stringify({ model: DEFAULT_MODEL, messages })
      });

      const data = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        const reply = data?.choices?.[0]?.message?.content?.trim() || "Maaf, respons kosong diterima dari OpenRouter.";
        return {
          ok: true,
          status: 200,
          reply,
          failoverUsed: i > 0,
          keySlot: "slot-" + candidate.index
        };
      }

      const errMsg = data?.error?.message || ("HTTP " + upstream.status);
      lastError = errMsg;
      lastStatus = upstream.status;

      if (isQuotaOrRateLimitError(upstream.status, errMsg)) {
        globalState.cooldowns.set(candidate.key, Date.now() + COOLDOWN_MS);
      }
    } catch (err) {
      lastError = err?.name === "TimeoutError" ? "Permintaan ke OpenRouter timeout." : (err?.message || "Network error");
    }
  }

  return {
    ok: false,
    status: lastStatus >= 400 ? lastStatus : 502,
    error: "Gagal terhubung ke KibaAI: " + lastError
  };
}
