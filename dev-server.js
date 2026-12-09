// Servidor local de desenvolvimento (opcional): node dev-server.js
// Serve o index.html e as funções de /api do mesmo jeito que a Vercel.
// Lê as chaves de um arquivo .env.local, se existir.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const routes = {
  "/api/analyze": () => import("./api/analyze.js"),
  "/api/grid": () => import("./api/grid.js"),
  "/api/config": () => import("./api/config.js"),
  "/api/kit": () => import("./api/kit.js"),
  "/api/cartela": () => import("./api/cartela.js"),
};

http.createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); };

  if (routes[path]) {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    const mod = await routes[path]();
    return mod.default(req, res);
  }
  if (path === "/" || path === "/index.html") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(await readFile("index.html"));
  }
  res.statusCode = 404; res.end("Not found");
}).listen(process.env.PORT || 3000, () => console.log(`http://localhost:${process.env.PORT || 3000}`));
