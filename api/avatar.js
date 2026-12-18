import crypto from "node:crypto";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB base64 payload limit
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

// Fallback in-memory untuk dev lokal jika tidak ada Upstash Redis
const memoryStore = globalThis.__kibaAvatarStore || (globalThis.__kibaAvatarStore = {
  avatar: null,
  updatedAt: null
});

function getRedisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

async function redisGet(key) {
  const cfg = getRedisConfig();
  if (!cfg) return undefined;
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
    cache: "no-store"
  });
  if (!res.ok) throw new Error(`Redis GET failed: ${res.status}`);
  const data = await res.json();
  return data.result ?? null;
}

async function redisSet(key, value) {
  const cfg = getRedisConfig();
  if (!cfg) return false;
  const res = await fetch(`${cfg.url}/set/${encodeURIComponent(key)}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(value)
  });
  if (!res.ok) throw new Error(`Redis SET failed: ${res.status}`);
  return true;
}

function getAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS || "";
  return raw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

function isOriginAllowed(req) {
  const origin = (req.headers.origin || "").trim().replace(/\/+$/, "");
  if (!origin) return true;
  const allowed = getAllowedOrigins();
  if (allowed.length === 0) {
    return origin.endsWith(".vercel.app") || origin.startsWith("http://localhost:");
  }
  return allowed.includes(origin);
}

function verifyOwnerSecret(req) {
  const secret = (process.env.PROFILE_ADMIN_TOKEN || "").trim();
  if (!secret) return false;
  const provided = String(req.headers["x-owner-token"] || "").trim();
  if (!provided) return false;
  const a = crypto.createHash("sha256").update(secret).digest();
  const b = crypto.createHash("sha256").update(provided).digest();
  return crypto.timingSafeEqual(a, b);
}

function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1];
  const b64 = match[2];
  if (!ALLOWED_MIME.has(mime)) return null;
  const buf = Buffer.from(b64, "base64");
  if (!buf.length || buf.length > MAX_BYTES) return null;
  return { mime, dataUrl: `data:${mime};base64,${buf.toString("base64")}`, size: buf.length };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: "Origin tidak diizinkan." });
  }

  const redisKey = "kiba:bio:avatar:v1";

  if (req.method === "GET") {
    try {
      const redisVal = await redisGet(redisKey);
      if (redisVal !== undefined) {
        const parsed = typeof redisVal === "string" ? (() => { try { return JSON.parse(redisVal); } catch { return null; } })() : redisVal;
        return res.status(200).json({
          ok: true,
          persistent: true,
          avatar: parsed?.avatar || null,
          updatedAt: parsed?.updatedAt || null
        });
      }
      return res.status(200).json({
        ok: true,
        persistent: false,
        avatar: memoryStore.avatar,
        updatedAt: memoryStore.updatedAt
      });
    } catch (err) {
      return res.status(500).json({ error: "Gagal membaca foto profil dari server." });
    }
  }

  if (req.method === "POST") {
    if (!verifyOwnerSecret(req)) {
      return res.status(401).json({
        error: "Token pemilik tidak valid atau PROFILE_ADMIN_TOKEN belum diatur di Vercel."
      });
    }

    const body = typeof req.body === "string" ? (() => {
      try { return JSON.parse(req.body); } catch { return null; }
    })() : req.body;

    if (!body || typeof body !== "object") {
      return res.status(400).json({ error: "Payload JSON tidak valid." });
    }

    if (body.reset === true) {
      const payload = { avatar: null, updatedAt: new Date().toISOString() };
      try {
        const savedRedis = await redisSet(redisKey, JSON.stringify(payload));
        if (!savedRedis) {
          memoryStore.avatar = null;
          memoryStore.updatedAt = payload.updatedAt;
        }
        return res.status(200).json({ ok: true, persistent: savedRedis, avatar: null });
      } catch {
        return res.status(500).json({ error: "Gagal mereset foto profil di server." });
      }
    }

    const parsed = parseDataUrl(body.avatar);
    if (!parsed) {
      return res.status(400).json({
        error: "Format foto harus JPEG/PNG/WEBP/GIF dan maksimal ~2MB."
      });
    }

    const payload = { avatar: parsed.dataUrl, updatedAt: new Date().toISOString() };
    try {
      const savedRedis = await redisSet(redisKey, JSON.stringify(payload));
      if (!savedRedis) {
        memoryStore.avatar = parsed.dataUrl;
        memoryStore.updatedAt = payload.updatedAt;
      }
      return res.status(200).json({
        ok: true,
        persistent: savedRedis,
        updatedAt: payload.updatedAt,
        warning: savedRedis
          ? undefined
          : "Storage Redis/KV belum terpasang di Vercel; tersimpan sementara di memori instance serverless."
      });
    } catch {
      return res.status(500).json({ error: "Gagal menyimpan foto profil ke server." });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}