import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  callOpenRouterWithFailover,
  checkRateLimit,
  getClientIp,
  getConfiguredKeys,
  getCoolingCount,
  getModelName,
  isOriginAllowed,
  sanitizeMessages
} from "./api/_openrouter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml"
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(payload));
}

function serveStatic(res, urlPath) {
  const safePath = urlPath === "/" ? "/index.html" : urlPath;
  const normalized = path.normalize(safePath).replace(/^(\.\.[/\\])+/, "");
  if (normalized.startsWith(".env") || normalized === "server.mjs" || normalized === "package.json" || normalized.startsWith("api")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }
  const filePath = path.join(__dirname, normalized);
  if (!filePath.startsWith(__dirname) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff"
  });
  fs.createReadStream(filePath).pipe(res);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 256000) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || "/", "http://localhost");

  if (req.method === "GET" && parsedUrl.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      model: getModelName(),
      keysConfigured: getConfiguredKeys().length,
      keysCoolingDown: getCoolingCount()
    });
    return;
  }

  if (req.method === "POST" && parsedUrl.pathname === "/api/kiba-chat") {
    if (!isOriginAllowed(req)) {
      sendJson(res, 403, { error: "Origin tidak diizinkan." });
      return;
    }
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      sendJson(res, 429, { error: "Terlalu banyak permintaan. Coba lagi sebentar." });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
      return;
    }
    const messages = sanitizeMessages(body.messages);
    if (messages.length === 0) {
      sendJson(res, 400, { error: "Pesan tidak boleh kosong." });
      return;
    }
    const result = await callOpenRouterWithFailover(messages, req.headers.origin);
    if (!result.ok) {
      sendJson(res, result.status, { error: result.error });
      return;
    }
    sendJson(res, 200, {
      reply: result.reply,
      failoverUsed: result.failoverUsed,
      keySlot: result.keySlot
    });
    return;
  }

  if (req.method === "GET") {
    serveStatic(res, parsedUrl.pathname);
    return;
  }

  res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Method not allowed");
});

const host = String.fromCharCode(49,50,55,46,48,46,48,46,49);
server.listen(PORT, host, () => {
  console.log("KibaAI backend running at http://" + host + ":" + PORT + " (keys loaded: " + getConfiguredKeys().length + ")");
});
