// Kit Cadeira Certa (order bump): ficha técnica do corte + 3 vistas (frente, lado, nuca)
// + guia de 30 dias. Só libera com código do kit (KIT_CODES).
// part = "sheet" (texto, rápido) ou "views" (imagem, ~25 s). A foto não é salva.
import {
  getMode, hasKit, codesFrom, readPhoto, claudeJSON, normalizeCut, sendError, httpError, FACE_SHAPES_EN,
} from "./_lib.js";
import { editImage, generateImage } from "./grid.js";

function sheetTool(mode) {
  const isMasc = mode.key === "masculino";
  const step = (i) => ({ type: "string", description: `Passo ${i} da execução, com medida (número da máquina, cm, ângulo ou tipo de tesoura/navalha).` });
  return {
    name: "ficha_tecnica",
    description: "Ficha técnica do corte para o profissional e guia de 30 dias para o cliente.",
    input_schema: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Uma frase que resume o corte para o profissional." },
        step1: step(1), step2: step(2), step3: step(3), step4: step(4), step5: step(5), step6: step(6),
        tools: { type: "string", description: "Ferramentas: máquina, pentes, tesoura, navalha, etc." },
        commonMistake: { type: "string", description: "O erro mais comum nesse corte e como evitar." },
        finishHowTo: { type: "string", description: "Como finalizar em casa no dia a dia, passo a passo curto." },
        productType: { type: "string", description: "Tipo de produto de finalização (sem marca), e quanto usar." },
        maintenanceWeeks: { type: "integer", minimum: 1, maximum: 12, description: "Em quantas semanas voltar pra manutenção." },
        week1: { type: "string", description: "O que esperar e fazer na semana 1." },
        week2to3: { type: "string", description: "Semanas 2 e 3." },
        week4: { type: "string", description: "Semana 4: sinais de que está na hora de manutenção." },
        finishNote: { type: "string", description: isMasc ? "Como a barba conversa com o corte." : "Como o acabamento (volume, franja, repartição) conversa com o corte." },
      },
      required: ["summary", "step1", "step2", "step3", "step4", "tools", "commonMistake", "finishHowTo", "productType", "maintenanceWeeks", "week1", "week2to3", "week4", "finishNote"],
    },
  };
}

function sheetPrompt(mode, cut, faceShape, finish) {
  return (
    `Você é um educador de ${mode.kid ? "cabeleireiro/barbeiro infantil" : mode.key === "masculino" ? "barbearia" : "salão de beleza"} da Barone Academy. ` +
    `Olhe a foto de ${mode.subjectPt} e escreva a ficha técnica do corte "${cut}" para o ${mode.pro} executar exatamente esse corte nessa pessoa. ` +
    `Formato do rosto já analisado: ${faceShape || "não informado"}. ${finish ? `Acabamento/barba recomendado: ${finish}.` : ""} ` +
    "Leve em conta a textura, a densidade e o comprimento atual do cabelo que aparecem na foto. " +
    "Passos em ordem de execução, com medidas concretas (número de pente/máquina, centímetros, ângulo de elevação, tipo de tesoura ou navalha). " +
    "Depois, o guia de 30 dias para o cliente: finalização em casa, tipo de produto (sem citar marca) e quando voltar." +
    (mode.kid ? " É uma criança: linguagem simples para os pais, sem química, tintura, maquiagem ou navalha perto da pele; foque em conforto e praticidade." : "") +
    " Português do Brasil, frases curtas. Não invente nada que contradiga a foto."
  );
}

function viewsPrompt(mode, cutEn, faceShape) {
  const shape = FACE_SHAPES_EN[faceShape] || faceShape || "";
  return [
    "Use the attached selfie as the identity reference. Create ONE photorealistic image with 3 equal panels side by side (left to right): front view, right-side profile view, and back-of-head view.",
    `All three panels show THIS EXACT SAME PERSON (a ${mode.subjectEn}) wearing the same haircut: ${cutEn}. Preserve the real face exactly (same facial structure, ${shape} face shape, skin tone, age).`,
    mode.key === "masculino" ? "Keep his beard exactly as in the photo." : mode.kid ? "This is a child: age-appropriate, natural hair color, no makeup, no hair dye." : "Keep her makeup as in the photo.",
    "The haircut must look identical in all three views so a barber/hairdresser can use it as a technical reference: show clearly the sides, the neckline/nape and the top length.",
    "Plain neutral light-gray studio background, even lighting, plain dark crew-neck t-shirt. Absolutely no text, letters, numbers, labels, arrows or watermarks.",
  ].join(" ");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    if (!hasKit(codesFrom(req.body))) throw httpError(403, "O Kit Cadeira Certa é liberado com o código do kit enviado após a compra.");
    const mode = getMode(req.body.mode);
    const cut = normalizeCut(req.body.cut, mode.cuts);
    if (!cut) throw httpError(400, "Corte não informado.");
    const faceShape = String(req.body.faceShape || "");
    const part = req.body.part === "views" ? "views" : "sheet";

    if (part === "sheet") {
      const d = await claudeJSON({ photo, prompt: sheetPrompt(mode, cut, faceShape, String(req.body.finish || "")), tool: sheetTool(mode), maxTokens: 2500 });
      const steps = [1, 2, 3, 4, 5, 6].map((i) => d[`step${i}`]).filter((x) => typeof x === "string" && x.trim()).map(String);
      const weeks = Math.max(1, Math.min(12, Math.round(Number(d.maintenanceWeeks) || 4)));
      return res.status(200).json({
        cut,
        sheet: {
          summary: String(d.summary || ""), steps, tools: String(d.tools || ""), commonMistake: String(d.commonMistake || ""),
          finishHowTo: String(d.finishHowTo || ""), productType: String(d.productType || ""), maintenanceWeeks: weeks,
          week1: String(d.week1 || ""), week2to3: String(d.week2to3 || ""), week4: String(d.week4 || ""), finishNote: String(d.finishNote || ""),
        },
      });
    }

    const key = (process.env.OPENAI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
    if (!key) throw httpError(500, "Servidor sem OPENAI_API_KEY configurada.");
    const cutEn = mode.en[mode.cuts.indexOf(cut)];
    const prompt = viewsPrompt(mode, cutEn, faceShape);
    const out = (await editImage(key, prompt, photo)) || (await generateImage(key, prompt));
    const img = out.data && out.data[0];
    const b64 = img?.b64_json;
    const mime = b64 && b64.startsWith("iVBOR") ? "image/png" : "image/jpeg";
    const imageUrl = b64 ? `data:${mime};base64,${b64}` : img?.url;
    if (!imageUrl) throw new Error("Imagem não retornada.");
    res.status(200).json({ cut, imageUrl });
  } catch (err) {
    sendError(res, err);
  }
}
