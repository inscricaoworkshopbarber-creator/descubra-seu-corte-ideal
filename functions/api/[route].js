// Cloudflare Pages Functions: roda as mesmas funções de /api (as da Vercel) sem mudar nada nelas.
// Rotas: /api/analyze, /api/grid, /api/kit, /api/cartela, /api/config
import "../_shim.js";
import analyze from "../../api/analyze.js";
import grid from "../../api/grid.js";
import kit from "../../api/kit.js";
import cartela from "../../api/cartela.js";
import config from "../../api/config.js";

const ROUTES = { analyze, grid, kit, cartela, config };

export async function onRequest(context) {
  const { request, env, params } = context;
  // As variáveis configuradas no painel da Cloudflare viram process.env.
  for (const [k, v] of Object.entries(env || {})) if (typeof v === "string") globalThis.process.env[k] = v;

  const handler = ROUTES[params.route];
  if (!handler) return new Response("Not found", { status: 404 });

  let body = {};
  if (request.method === "POST") {
    try { body = await request.json(); } catch (_) { body = {}; }
  }
  const req = { method: request.method, body, headers: Object.fromEntries(request.headers) };

  return new Promise((resolve) => {
    let status = 200;
    const headers = new Headers();
    const res = {
      setHeader(k, v) { headers.set(k, v); return res; },
      status(c) { status = c; return res; },
      json(o) {
        headers.set("Content-Type", "application/json; charset=utf-8");
        if (!headers.has("Cache-Control")) headers.set("Cache-Control", "no-store");
        resolve(new Response(JSON.stringify(o), { status, headers }));
      },
      end(t) { resolve(new Response(t ?? "", { status, headers })); },
    };
    Promise.resolve(handler(req, res)).catch((err) => {
      resolve(new Response(JSON.stringify({ error: "Não consegui concluir agora. Tente de novo em instantes." }), { status: 500, headers: { "Content-Type": "application/json" } }));
      console.error(err);
    });
  });
}
