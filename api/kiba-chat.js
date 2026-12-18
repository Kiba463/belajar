import {
  callOpenRouterWithFailover,
  checkRateLimit,
  getClientIp,
  isOriginAllowed,
  sanitizeMessages
} from "./_openrouter.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!isOriginAllowed(req)) {
    return res.status(403).json({ error: "Origin tidak diizinkan." });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return res.status(429).json({ error: "Terlalu banyak permintaan. Coba lagi sebentar." });
  }

  const body = typeof req.body === "string" ? (() => {
    try { return JSON.parse(req.body); } catch { return null; }
  })() : req.body;

  if (!body || typeof body !== "object") {
    return res.status(400).json({ error: "Payload JSON tidak valid." });
  }

  const messages = sanitizeMessages(body.messages);
  if (messages.length === 0) {
    return res.status(400).json({ error: "Pesan tidak boleh kosong." });
  }

  const result = await callOpenRouterWithFailover(messages, req.headers.origin);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }

  return res.status(200).json({
    reply: result.reply,
    failoverUsed: result.failoverUsed,
    keySlot: result.keySlot
  });
}
