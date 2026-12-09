// generateGrid — descreve a aparência a partir da selfie (em inglês) e gera
// uma imagem texto-para-imagem 4×3 com os 12 cortes, na ordem fixa.
// Nada é salvo: a imagem volta como data URL direto pro celular do usuário.
import {
  CUTS, CUTS_EN, FACE_SHAPES_EN, readPhoto, claudeJSON, normalizeCut, clampPct, sendError, httpError,
} from "./_lib.js";

const DESCRIBE_TOOL = {
  name: "aparencia",
  description: "Neutral physical description of the man in the photo, in English, for an image generator.",
  input_schema: {
    type: "object",
    properties: {
      approxAge: { type: "string", description: "e.g. 'late 20s'" },
      skinTone: { type: "string" },
      hairColor: { type: "string" },
      hairTexture: { type: "string", description: "straight, wavy, curly, coily…" },
      beard: { type: "string", description: "current facial hair" },
      faceShape: { type: "string" },
      otherFeatures: { type: "string", description: "eyebrows, eye shape, nose, build — short and neutral" },
    },
    required: ["approxAge", "skinTone", "hairColor", "hairTexture", "beard", "faceShape", "otherFeatures"],
  },
};

const DESCRIBE_PROMPT =
  "Describe the man in this selfie for an illustrator, in English, using short neutral physical terms only: approximate age, skin tone, hair color and texture, current beard, face shape and a few other visible features. Do not guess identity, name, ethnicity labels or personal traits.";

function buildPrompt(desc, faceShape) {
  const shape = FACE_SHAPES_EN[faceShape] || desc.faceShape;
  const panels = CUTS_EN.map((c, i) => `panel ${i + 1}: ${c}`).join("; ");
  return [
    "A photorealistic contact sheet: one image divided into a clean grid of 4 columns and 3 rows (12 equal panels) with thin uniform gutters.",
    `Every panel shows the SAME man, front-facing head-and-shoulders barbershop studio portrait: ${desc.approxAge}, ${desc.skinTone} skin, ${desc.hairColor} hair with ${desc.hairTexture} texture, ${shape} face shape, ${desc.otherFeatures}. Beard: ${desc.beard}.`,
    "Same face, same lighting, same warm neutral beige background, same dark crew-neck t-shirt in all panels. Only the haircut changes.",
    `Panels in reading order (left to right, top to bottom) — ${panels}.`,
    "Absolutely no text, letters, numbers, labels, captions, logos or watermarks anywhere in the image.",
  ].join(" ");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    const faceShape = String(req.body.faceShape || "");
    const bestCut = normalizeCut(req.body.bestCut);
    const bestPercent = clampPct(req.body.bestPercent);

    const key = (process.env.OPENAI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
    if (!key) throw httpError(500, "Servidor sem OPENAI_API_KEY configurada.");

    // 1 · Lendo suas características da selfie
    const desc = await claudeJSON({ photo, prompt: DESCRIBE_PROMPT, tool: DESCRIBE_TOOL, maxTokens: 600 });

    // 2 e 3 · Desenhando os 12 cortes e montando a grade 4×3
    const r = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-1",
        prompt: buildPrompt(desc, faceShape),
        size: "1536x1024",
        quality: process.env.OPENAI_IMAGE_QUALITY || "medium",
        output_format: "jpeg",
        output_compression: 85,
        n: 1,
      }),
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => "");
      throw new Error(`OpenAI ${r.status}: ${txt.slice(0, 300)}`);
    }
    const out = await r.json();
    const img = out.data && out.data[0];
    const imageUrl = img?.b64_json ? `data:image/jpeg;base64,${img.b64_json}` : img?.url;
    if (!imageUrl) throw new Error("Imagem não retornada.");

    res.status(200).json({ imageUrl, cuts: CUTS, bestCut, bestPercent });
  } catch (err) {
    sendError(res, err);
  }
}
