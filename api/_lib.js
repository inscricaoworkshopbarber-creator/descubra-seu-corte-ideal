// Utilitários compartilhados pelas funções do servidor.
// Arquivos em /api que começam com "_" não viram rota na Vercel.

export const CUTS = [
  "Topete texturizado",
  "Degradê médio com fringe",
  "Social clássico repartido",
  "Buzz cut",
  "Degradê alto navalhado",
  "Crop texturizado",
  "Pompadour",
  "Mullet moderno",
  "Cabelo médio repartido ao meio",
  "Cacheado natural com volume",
  "Degradê baixo com risco",
  "Militar curto",
];

// Mesma ordem dos CUTS — usada só no prompt da imagem (em inglês).
export const CUTS_EN = [
  "textured quiff",
  "mid fade with a textured fringe falling on the forehead",
  "classic side-part gentleman's cut, neatly combed",
  "buzz cut, very short all over",
  "high skin fade, razor-finished sides, short textured top",
  "textured French crop with a short blunt fringe",
  "pompadour, voluminous and swept back",
  "modern mullet, short sides with longer textured back",
  "medium-length hair with a middle part (curtains)",
  "natural voluminous curls",
  "low fade with a shaved hard part line",
  "short military high-and-tight",
];

export const FACE_SHAPES = [
  "oval",
  "redondo",
  "quadrado",
  "retangular",
  "triangular",
  "triangular invertido",
  "diamante",
];

export const FACE_SHAPES_EN = {
  oval: "oval",
  redondo: "round",
  quadrado: "square",
  retangular: "rectangular (oblong)",
  triangular: "triangular (wider jaw)",
  "triangular invertido": "inverted triangle (wider forehead)",
  diamante: "diamond",
};

export const CUT_LIST_TEXT = CUTS.map((c, i) => `${i + 1} ${c}`).join(", ");

const MAX_B64 = 8 * 1024 * 1024; // ~6 MB de imagem

export function readPhoto(body) {
  if (!body || typeof body !== "object") throw httpError(400, "Pedido inválido.");
  let { image, mimeType } = body;
  if (typeof image !== "string" || !image) throw httpError(400, "Foto não enviada.");
  const m = image.match(/^data:(image\/(?:jpeg|png));base64,(.*)$/);
  if (m) {
    mimeType = m[1];
    image = m[2];
  }
  if (!["image/jpeg", "image/png"].includes(mimeType)) {
    throw httpError(400, "Formato de foto não suportado. Use JPEG ou PNG.");
  }
  if (image.length > MAX_B64) throw httpError(413, "Foto grande demais.");
  if (!/^[A-Za-z0-9+/=\s]+$/.test(image.slice(0, 200))) throw httpError(400, "Foto inválida.");
  return { data: image, mimeType };
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Chama o Claude com visão e força a resposta estruturada (JSON) via tool use.
export async function claudeJSON({ photo, prompt, tool, maxTokens = 1500 }) {
  const key = (process.env.ANTHROPIC_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  if (!key) throw httpError(500, "Servidor sem ANTHROPIC_API_KEY configurada.");

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      tools: [tool],
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: photo.mimeType, data: photo.data } },
            { type: "text", text: prompt + "\n\nObrigatório: entregue a resposta chamando a ferramenta " + tool.name + " (ela é o seu JSON). Não escreva nada fora dela." },
          ],
        },
      ],
    }),
  });

  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    if (r.status === 401 || r.status === 403) throw httpError(500, "Chave da Anthropic inválida no servidor (ANTHROPIC_API_KEY). Gere uma em console.anthropic.com → API Keys.");
    if (r.status === 400 && /credit|billing/i.test(txt)) throw httpError(500, "Conta da Anthropic sem crédito. Adicione crédito em console.anthropic.com → Billing.");
    if (r.status === 404 && /model/i.test(txt)) throw httpError(500, "Modelo não encontrado. Confira ANTHROPIC_MODEL na Vercel.");
    throw new Error(`Anthropic ${r.status}: ${txt.slice(0, 300)}`);
  }
  const json = await r.json();
  const block = (json.content || []).find((b) => b.type === "tool_use" && b.name === tool.name);
  if (block && block.input) return block.input;
  // Plano B: JSON escrito no texto da resposta.
  const text = (json.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const m = text.match(/\{[\s\S]*\}/);
  if (m) {
    try { return JSON.parse(m[0]); } catch (_) {}
  }
  throw new Error("Resposta sem JSON estruturado.");
}

export function clampPct(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, v));
}

// Garante que o nome do corte é um dos 12 fixos.
export function normalizeCut(name) {
  if (typeof name !== "string") return null;
  const strip = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const n = strip(name.replace(/^\s*\d+\s*[-.)·]?\s*/, ""));
  const exact = CUTS.find((c) => strip(c) === n);
  if (exact) return exact;
  return CUTS.find((c) => n.includes(strip(c)) || strip(c).includes(n)) || null;
}

// Texto técnico curto pra diagnóstico, sem nenhuma chave.
export function safeDetail(err) {
  const m = String((err && err.message) || err || "");
  return m.replace(/sk-[A-Za-z0-9_\-]+/g, "[chave]").slice(0, 200);
}

export function sendError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: err.status ? err.message : "Não consegui concluir agora. Tente de novo em instantes.",
    detail: err.detail || (err.status ? undefined : safeDetail(err)),
  });
}
