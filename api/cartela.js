// Sua Cartela de Cores — Coloração Pessoal com IA (upsell).
// part = "sheet": estação, cartela, neutros, metais, peças-chave e looks (texto, rápido).
// part = "tryon": a pessoa vestindo 4 cores da cartela, lado a lado (imagem, ~25 s).
// Só libera com código da cartela (CARTELA_CODES). A foto não é salva.
import { getMode, hasCartela, codesFrom, readPhoto, claudeJSON, sendError, httpError } from "./_lib.js";
import { editImage, generateImage } from "./grid.js";

export const SEASONS = [
  "Primavera Clara", "Primavera Quente", "Primavera Brilhante",
  "Verão Claro", "Verão Frio", "Verão Suave",
  "Outono Suave", "Outono Quente", "Outono Profundo",
  "Inverno Profundo", "Inverno Frio", "Inverno Brilhante",
];

function sheetTool(mode) {
  const props = {
    season: { type: "string", enum: SEASONS },
    undertone: { type: "string", enum: ["quente", "frio", "neutro"] },
    contrast: { type: "string", enum: ["baixo", "médio", "alto"] },
    intensity: { type: "string", enum: ["suave", "média", "viva"] },
    explanation: { type: "string", description: "2 a 3 frases simples: por que essa estação, olhando pele, olhos e cabelo." },
    bestNeutralDark: { type: "string", description: "Neutro escuro ideal no lugar do preto (ou o próprio preto)." },
    bestNeutralLight: { type: "string", description: "Neutro claro ideal (branco, off-white, creme…)." },
    metal: { type: "string", enum: ["dourado", "prateado", "os dois"] },
  };
  const req = ["season", "undertone", "contrast", "intensity", "explanation", "bestNeutralDark", "bestNeutralLight", "metal"];
  for (let i = 1; i <= 12; i++) {
    props[`color${i}Name`] = { type: "string" };
    props[`color${i}Hex`] = { type: "string", description: "#RRGGBB" };
    if (i <= 8) req.push(`color${i}Name`, `color${i}Hex`);
  }
  for (let i = 1; i <= 5; i++) {
    props[`avoid${i}Name`] = { type: "string" };
    props[`avoid${i}Hex`] = { type: "string", description: "#RRGGBB" };
  }
  for (let i = 1; i <= 10; i++) props[`piece${i}`] = { type: "string", description: "Peça-chave nas cores da cartela, ex.: 'camisa de linho off-white'." };
  for (let i = 1; i <= 3; i++) props[`look${i}`] = { type: "string", description: "Um look pronto combinando peças e cores da cartela, com a ocasião." };
  req.push("piece1", "piece2", "piece3", "piece4", "piece5", "look1", "look2", "look3");
  if (mode.key === "feminino") {
    props.lipstick = { type: "string", description: "Tons de batom que valorizam." };
    props.blush = { type: "string", description: "Tons de blush." };
    props.hairColor = { type: "string", description: "Tons de coloração de cabelo que harmonizam (e quais evitar)." };
    req.push("lipstick", "blush", "hairColor");
  } else if (mode.key === "masculino") {
    props.hairColor = { type: "string", description: "Tons de cabelo/barba que harmonizam, se a pessoa quiser colorir (e quais evitar)." };
    req.push("hairColor");
  }
  return {
    name: "cartela_de_cores",
    description: "Análise de coloração pessoal (cartela de cores).",
    input_schema: { type: "object", properties: props, required: req },
  };
}

function sheetPrompt(mode) {
  return (
    `Você é consultor(a) de imagem especialista em coloração pessoal (método das 12 estações). Analise a foto de ${mode.subjectPt}: ` +
    "subtom da pele, cor dos olhos, cor natural do cabelo, contraste entre eles e intensidade. Defina a estação e monte a cartela de cores para roupas: " +
    "até 12 cores que valorizam (com hex aproximado) e até 5 que apagam o rosto, o melhor neutro escuro e claro, o metal (dourado ou prateado), " +
    "10 peças-chave de guarda-roupa nessas cores e 3 looks prontos com ocasião." +
    (mode.kid ? " É uma criança: só cores de roupa, alegres e práticas para o dia a dia e a escola; nada de maquiagem nem tintura; linguagem simples para os pais." : "") +
    (mode.key === "feminino" ? " Inclua tons de batom, blush e de coloração de cabelo que harmonizam." : "") +
    (mode.key === "masculino" ? " Inclua tons de cabelo e barba que harmonizam, caso ele queira colorir." : "") +
    " A luz da foto pode distorcer as cores: considere isso e seja coerente. Português do Brasil, frases curtas."
  );
}

function tryonPrompt(mode, colors) {
  const list = colors.map((c, i) => `panel ${i + 1}: a plain crew-neck t-shirt in ${c.name} (${c.hex})`).join("; ");
  return [
    "Use the attached selfie as the identity reference. Create ONE photorealistic image: a clean grid of 2 columns by 2 rows (4 equal panels) with thin uniform gutters.",
    `Every panel shows THIS EXACT SAME PERSON (a ${mode.subjectEn}), front-facing head-and-shoulders portrait, same face, same hair, same expression, same soft daylight, same light-gray background.`,
    mode.kid ? "This is a child: age-appropriate, natural look." : "",
    `Only the t-shirt color changes, in reading order — ${list}. Render each shirt color accurately.`,
    "Absolutely no text, letters, numbers, labels or watermarks anywhere.",
  ].join(" ");
}

const hexOk = (h) => (/^#[0-9a-f]{6}$/i.test(String(h || "")) ? String(h) : null);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    if (!hasCartela(codesFrom(req.body))) throw httpError(403, "A Cartela de Cores é liberada com o código da cartela enviado após a compra.");
    const mode = getMode(req.body.mode);
    const part = req.body.part === "tryon" ? "tryon" : "sheet";

    if (part === "sheet") {
      const d = await claudeJSON({ photo, prompt: sheetPrompt(mode), tool: sheetTool(mode), maxTokens: 3000 });
      const colors = [];
      for (let i = 1; i <= 12; i++) {
        const name = d[`color${i}Name`]; const hex = hexOk(d[`color${i}Hex`]);
        if (name && hex) colors.push({ name: String(name), hex });
      }
      const avoid = [];
      for (let i = 1; i <= 5; i++) {
        const name = d[`avoid${i}Name`]; const hex = hexOk(d[`avoid${i}Hex`]);
        if (name) avoid.push({ name: String(name), hex: hex || "#999999" });
      }
      const pieces = []; for (let i = 1; i <= 10; i++) if (d[`piece${i}`]) pieces.push(String(d[`piece${i}`]));
      const looks = []; for (let i = 1; i <= 3; i++) if (d[`look${i}`]) looks.push(String(d[`look${i}`]));
      return res.status(200).json({
        sheet: {
          season: SEASONS.includes(d.season) ? d.season : String(d.season || ""),
          undertone: String(d.undertone || ""), contrast: String(d.contrast || ""), intensity: String(d.intensity || ""),
          explanation: String(d.explanation || ""),
          neutralDark: String(d.bestNeutralDark || ""), neutralLight: String(d.bestNeutralLight || ""), metal: String(d.metal || ""),
          colors, avoid, pieces, looks,
          lipstick: d.lipstick ? String(d.lipstick) : null, blush: d.blush ? String(d.blush) : null,
          hairColor: !mode.kid && d.hairColor ? String(d.hairColor) : null,
        },
      });
    }

    const colors = (Array.isArray(req.body.colors) ? req.body.colors : [])
      .map((c) => ({ name: String(c && c.name || "").slice(0, 40), hex: hexOk(c && c.hex) }))
      .filter((c) => c.name && c.hex).slice(0, 4);
    if (colors.length < 4) throw httpError(400, "Informe 4 cores da cartela.");
    const key = (process.env.OPENAI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
    if (!key) throw httpError(500, "Servidor sem OPENAI_API_KEY configurada.");
    const prompt = tryonPrompt(mode, colors);
    const out = (await editImage(key, prompt, photo)) || (await generateImage(key, prompt));
    const img = out.data && out.data[0];
    const b64 = img?.b64_json;
    const mime = b64 && b64.startsWith("iVBOR") ? "image/png" : "image/jpeg";
    const imageUrl = b64 ? `data:${mime};base64,${b64}` : img?.url;
    if (!imageUrl) throw new Error("Imagem não retornada.");
    res.status(200).json({ imageUrl, colors });
  } catch (err) {
    sendError(res, err);
  }
}
