import { getConfiguredKeys, getCoolingCount, getModelName } from "./_openrouter.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Cache-Control", "no-store");
    return res.status(405).json({ error: "Method not allowed" });
  }
  const keys = getConfiguredKeys();
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).json({
    ok: true,
    model: getModelName(),
    keysConfigured: keys.length,
    keysCoolingDown: getCoolingCount()
  });
}
