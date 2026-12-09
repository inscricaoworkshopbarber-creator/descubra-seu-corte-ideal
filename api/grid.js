// generateGrid — descreve a aparência a partir da selfie (em inglês) e gera
// uma imagem texto-para-imagem 4×3 com os 12 cortes, na ordem fixa.
// Nada é salvo: a imagem volta como data URL direto pro celular do usuário.
import {
  getMode, hasAccess, codesFrom, FACE_SHAPES_EN, readPhoto, claudeJSON, normalizeCut, clampPct, sendError, httpError,
} from "./_lib.js";

const DESCRIBE_TOOL = {
  name: "aparencia",
  description: "Neutral physical description of the person in the photo, in English, for an image generator.",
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
  "Describe the person in this selfie for an illustrator, in English, using short neutral physical terms only: approximate age, skin tone, hair color and texture, current beard, face shape and a few other visible features. Do not guess identity, name, ethnicity labels or personal traits.";

function buildPrompt(desc, faceShape, mode) {
  const shape = FACE_SHAPES_EN[faceShape] || desc.faceShape;
  const panels = mode.en.map((c, i) => `panel ${i + 1}: ${c}`).join("; ");
  return [
    "A photorealistic contact sheet: one image divided into a clean grid of 4 columns and 3 rows (12 equal panels) with thin uniform gutters.",
    `Every panel shows the SAME ${mode.subjectEn}, front-facing head-and-shoulders barbershop studio portrait: ${desc.approxAge}, ${desc.skinTone} skin, ${desc.hairColor} hair with ${desc.hairTexture} texture, ${shape} face shape, ${desc.otherFeatures}.` + (mode.key === "masculino" ? ` Beard: ${desc.beard}.` : "") + (mode.kid ? " Age-appropriate, natural hair color, no makeup, no hair dye." : ""),
    `Same face, same lighting, same warm neutral beige background, same plain ${mode.kid ? "colorful" : "dark"} crew-neck t-shirt in all panels. Only the haircut changes.`,
    `Panels in reading order (left to right, top to bottom) — ${panels}.`,
    "Absolutely no text, letters, numbers, labels, captions, logos or watermarks anywhere in the image.",
  ].join(" ");
}

// Modelos tentados em ordem: o primeiro liberado na conta é usado.
const MODELS = [process.env.OPENAI_IMAGE_MODEL, "gpt-image-2.5-flare", "gpt-image-2", "gpt-image-1.5", "gpt-image-1"]
  .filter((m, i, a) => m && a.indexOf(m) === i);

async function callImages(key, body, endpoint = "generations") {
  const r = await fetch(`https://api.openai.com/v1/images/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const txt = await r.text();
  let json = null;
  try { json = JSON.parse(txt); } catch (_) {}
  return { ok: r.ok, status: r.status, json, txt };
}

export async function generateImage(key, prompt) {
  let last = "";
  for (const model of MODELS) {
    const full = {
      model, prompt, n: 1, size: "1536x1024",
      quality: process.env.OPENAI_IMAGE_QUALITY || "medium",
      output_format: "jpeg", output_compression: 85,
    };
    let r = await callImages(key, full);
    const msg = (r.json && r.json.error && r.json.error.message) || r.txt;
    if (r.ok) return r.json;
    if (r.status === 401) throw httpError(500, "Chave da OpenAI inválida no servidor (OPENAI_API_KEY).");
    if (r.status === 429 || /billing|quota|credit/i.test(msg)) throw httpError(500, "Conta da OpenAI sem crédito ou com limite atingido.");
    if (/model/i.test(msg) && /(not exist|not found|does not have access|verify|verified)/i.test(msg)) { last = msg; continue; }
    // Parâmetro não aceito por esse modelo: tenta de novo só com o essencial.
    if (r.status === 400) {
      r = await callImages(key, { model, prompt, n: 1, size: "1536x1024" });
      if (r.ok) return r.json;
      last = (r.json && r.json.error && r.json.error.message) || r.txt;
      continue;
    }
    throw new Error(`OpenAI ${r.status}: ${String(msg).slice(0, 300)}`);
  }
  throw new Error(`Nenhum modelo de imagem liberado: ${String(last).slice(0, 300)}`);
}

function buildEditPrompt(desc, faceShape, mode) {
  const shape = FACE_SHAPES_EN[faceShape] || desc.faceShape;
  const panels = mode.en.map((c, i) => `panel ${i + 1}: ${c}`).join("; ");
  const keep = mode.key === "masculino" ? " Keep his current beard exactly as in the photo." : mode.kid ? " This is a child: keep it age-appropriate, natural hair color, no makeup, no hair dye." : " Keep her makeup exactly as in the photo.";
  return [
    "Use the attached selfie as the identity reference. Create ONE photorealistic image: a clean grid of 4 columns by 3 rows (12 equal panels) with thin uniform gutters.",
    "Every panel shows THIS EXACT SAME PERSON from the photo (a " + mode.subjectEn + ") — preserve the real face exactly: same facial structure, " + shape + " face shape, eyes, eyebrows, nose, lips, ears, skin tone, skin texture, age and expression." + keep + " Do not beautify, slim, age or change the face in any way.",
    "Front-facing head-and-shoulders portrait, same lighting, same warm neutral beige background and same plain " + (mode.kid ? "colorful" : "dark") + " crew-neck t-shirt in every panel. ONLY the hairstyle changes, keeping the natural hair color (" + desc.hairColor + ") and texture (" + desc.hairTexture + ") where the cut allows.",
    `Panels in reading order (left to right, top to bottom) — ${panels}.`,
    "Absolutely no text, letters, numbers, labels, captions, logos or watermarks anywhere in the image.",
  ].join(" ");
}

// Edição com a selfie como referência: o rosto fica muito mais fiel.
const EDIT_MODELS = [process.env.OPENAI_IMAGE_EDIT_MODEL, "gpt-image-2.6-sunburst", "gpt-image-2.5-sunburst", "gpt-image-1.5", "gpt-image-2"]
  .filter((m, i, a) => m && a.indexOf(m) === i);

export async function editImage(key, prompt, photo) {
  let last = "";
  for (const model of EDIT_MODELS) {
    const body = {
      model, prompt, n: 1, size: "1536x1024",
      images: [{ image_url: `data:${photo.mimeType};base64,${photo.data}` }],
      quality: process.env.OPENAI_IMAGE_QUALITY || "medium",
      output_format: "jpeg", output_compression: 85,
    };
    if (model === "gpt-image-1.5") body.input_fidelity = "high";
    let r = await callImages(key, body, "edits");
    const msg = (r.json && r.json.error && r.json.error.message) || r.txt;
    if (r.ok) return r.json;
    if (r.status === 401) throw httpError(500, "Chave da OpenAI inválida no servidor (OPENAI_API_KEY).");
    if (r.status === 429 || /billing|quota|credit/i.test(msg)) throw httpError(500, "Conta da OpenAI sem crédito ou com limite atingido.");
    if (/safety|moderation|rejected/i.test(msg)) throw httpError(422, "A IA de imagem recusou essa foto. Tente outra selfie, de frente e com boa luz.");
    last = msg;
  }
  console.error("Edição indisponível, usando texto-para-imagem:", String(last).slice(0, 300));
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    if (!hasAccess(codesFrom(req.body))) throw httpError(403, "A grade é liberada com o código de acesso enviado após a compra.");
    const faceShape = String(req.body.faceShape || "");
    const mode = getMode(req.body.mode);
    const bestCut = normalizeCut(req.body.bestCut, mode.cuts);
    const bestPercent = clampPct(req.body.bestPercent);

    const key = (process.env.OPENAI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
    if (!key) throw httpError(500, "Servidor sem OPENAI_API_KEY configurada.");

    // 1 · Lendo suas características da selfie
    const desc = await claudeJSON({ photo, prompt: DESCRIBE_PROMPT, tool: DESCRIBE_TOOL, maxTokens: 600 });

    // 2 e 3 · Desenhando os 12 cortes e montando a grade 4×3
    // Primeiro tenta editar a partir da selfie (rosto fiel); se não der, gera por texto.
    const out = (await editImage(key, buildEditPrompt(desc, faceShape, mode), photo)) || (await generateImage(key, buildPrompt(desc, faceShape, mode)));
    const img = out.data && out.data[0];
    const b64 = img?.b64_json;
    const mime = b64 && b64.startsWith("iVBOR") ? "image/png" : "image/jpeg";
    const imageUrl = b64 ? `data:${mime};base64,${b64}` : img?.url;
    if (!imageUrl) throw new Error("Imagem não retornada.");

    res.status(200).json({ imageUrl, mode: mode.key, cuts: mode.cuts, bestCut, bestPercent });
  } catch (err) {
    sendError(res, err);
  }
}
