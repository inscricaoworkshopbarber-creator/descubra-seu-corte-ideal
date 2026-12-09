// analyzeSelfie — recebe só a foto, roda os 3 testes em paralelo e devolve JSON.
// A foto não é salva em lugar nenhum: fica só na memória desta requisição.
import {
  CUTS, FACE_SHAPES, CUT_LIST_TEXT, readPhoto, claudeJSON, safeDetail, clampPct, normalizeCut, sendError, httpError,
} from "./_lib.js";

const cutEnum = { type: "string", enum: CUTS };
const pct = { type: "integer", minimum: 0, maximum: 100 };

const TESTS = {
  1: {
    prompt:
      `Analise esta foto de um homem de frente, com boa luz. Determine o formato do rosto (oval, redondo, quadrado, retangular, triangular, triangular invertido ou diamante), justificando com testa, maçãs do rosto e mandíbula. Identifique o terço dominante do rosto. Entre os 12 cortes fixos [${CUT_LIST_TEXT}], indique os 3 que mais combinam com ele, com % de MATCH para cada um, e os 2 que ele deve evitar. Indique a barba ideal (formato, comprimento e contorno). Responda só em JSON com os campos: faceShape, faceShapeReason, dominantThird, bestMatchCut, bestMatchPercent, bestMatchReason, secondOptionCut, secondOptionPercent, secondOptionWhen, topCuts (3), avoidCuts (2), idealBeard.` +
      `\nUse exatamente os nomes dos 12 cortes. Escreva em português do Brasil, frases curtas e diretas. Em faceVisible, diga se há um rosto humano visível e analisável na foto.`,
    tool: {
      name: "teste_rosto",
      description: "Resultado do Teste 1 (rosto).",
      input_schema: {
        type: "object",
        properties: {
          faceVisible: { type: "boolean" },
          faceShape: { type: "string", enum: FACE_SHAPES },
          faceShapeReason: { type: "string", description: "Justificativa com testa, maçãs do rosto e mandíbula." },
          dominantThird: { type: "string", description: "Frase sobre o terço dominante do rosto." },
          bestMatchCut: cutEnum,
          bestMatchPercent: pct,
          bestMatchReason: { type: "string", description: "Uma frase com o motivo." },
          secondOptionCut: cutEnum,
          secondOptionPercent: pct,
          secondOptionWhen: { type: "string", description: "Quando a segunda opção é a melhor escolha." },
          topCuts: {
            type: "array", minItems: 3, maxItems: 3,
            items: { type: "object", properties: { cut: cutEnum, matchPercent: pct }, required: ["cut", "matchPercent"] },
          },
          avoidCuts: { type: "array", minItems: 2, maxItems: 2, items: cutEnum },
          idealBeard: { type: "string", description: "Formato, comprimento e contorno." },
        },
        required: ["faceVisible", "faceShape", "faceShapeReason", "dominantThird", "bestMatchCut", "bestMatchPercent", "bestMatchReason", "secondOptionCut", "secondOptionPercent", "secondOptionWhen", "topCuts", "avoidCuts", "idealBeard"],
      },
    },
  },
  2: {
    prompt:
      "Analise o tom de pele do homem desta foto. Determine o subtom (quente, frio ou neutro). Liste até 5 cores que mais valorizam esse tom de pele, cada uma com uma peça de roupa onde ela funciona. Liste até 3 cores que ele deve evitar. Responda só em JSON com os campos: skinUndertone, bestColors (até 5, cada um com name e garment), avoidColors (até 3)." +
      "\nEm cada cor, inclua também hex (código #RRGGBB aproximado da cor). Nomes de cor e peças em português do Brasil (ex.: camiseta, camisa, blazer).",
    tool: {
      name: "teste_cores",
      description: "Resultado do Teste 2 (cores).",
      input_schema: {
        type: "object",
        properties: {
          skinUndertone: { type: "string", enum: ["quente", "frio", "neutro"] },
          bestColors: {
            type: "array", minItems: 1, maxItems: 5,
            items: {
              type: "object",
              properties: { name: { type: "string" }, garment: { type: "string" }, hex: { type: "string" } },
              required: ["name", "garment", "hex"],
            },
          },
          avoidColors: { type: "array", maxItems: 3, items: { type: "string" } },
        },
        required: ["skinUndertone", "bestColors", "avoidColors"],
      },
    },
  },
  3: {
    prompt:
      `Compare o rosto desta foto com os 12 cortes fixos [${CUT_LIST_TEXT}]. Confirme o melhor corte e o segundo melhor, com % de MATCH para cada um. Responda só em JSON com os campos: bestMatchCut, bestMatchPercent, secondOptionCut, secondOptionPercent.` +
      "\nUse exatamente os nomes dos 12 cortes. O segundo corte precisa ser diferente do primeiro.",
    tool: {
      name: "teste_match",
      description: "Resultado do Teste 3 (grade/MATCH).",
      input_schema: {
        type: "object",
        properties: {
          bestMatchCut: cutEnum,
          bestMatchPercent: pct,
          secondOptionCut: cutEnum,
          secondOptionPercent: pct,
        },
        required: ["bestMatchCut", "bestMatchPercent", "secondOptionCut", "secondOptionPercent"],
      },
    },
  },
};

function clean(n, d) {
  if (n === 1) {
    return {
      faceVisible: d.faceVisible !== false,
      faceShape: d.faceShape,
      faceShapeReason: String(d.faceShapeReason || ""),
      dominantThird: String(d.dominantThird || ""),
      bestMatchCut: normalizeCut(d.bestMatchCut),
      bestMatchPercent: clampPct(d.bestMatchPercent),
      bestMatchReason: String(d.bestMatchReason || ""),
      secondOptionCut: normalizeCut(d.secondOptionCut),
      secondOptionPercent: clampPct(d.secondOptionPercent),
      secondOptionWhen: String(d.secondOptionWhen || ""),
      topCuts: (d.topCuts || []).map((t) => ({ cut: normalizeCut(t.cut), matchPercent: clampPct(t.matchPercent) })).filter((t) => t.cut).slice(0, 3),
      avoidCuts: (d.avoidCuts || []).map(normalizeCut).filter(Boolean).slice(0, 2),
      idealBeard: String(d.idealBeard || ""),
    };
  }
  if (n === 2) {
    return {
      skinUndertone: d.skinUndertone,
      bestColors: (d.bestColors || []).slice(0, 5).map((c) => ({
        name: String(c.name || ""),
        garment: String(c.garment || ""),
        hex: /^#[0-9a-f]{6}$/i.test(c.hex || "") ? c.hex : "#9a7b24",
      })),
      avoidColors: (d.avoidColors || []).slice(0, 3).map(String),
    };
  }
  return {
    bestMatchCut: normalizeCut(d.bestMatchCut),
    bestMatchPercent: clampPct(d.bestMatchPercent),
    secondOptionCut: normalizeCut(d.secondOptionCut),
    secondOptionPercent: clampPct(d.secondOptionPercent),
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    let wanted = Array.isArray(req.body.tests) ? req.body.tests.map(Number).filter((n) => TESTS[n]) : [1, 2, 3];
    if (!wanted.length) wanted = [1, 2, 3];

    const settled = await Promise.allSettled(
      wanted.map((n) => claudeJSON({ photo, prompt: TESTS[n].prompt, tool: TESTS[n].tool }).then((d) => clean(n, d)))
    );

    const data = {};
    const failedTests = [];
    settled.forEach((s, i) => {
      const n = wanted[i];
      if (s.status === "fulfilled") data["test" + n] = s.value;
      else {
        console.error(`Teste ${n} falhou:`, s.reason);
        failedTests.push(n);
      }
    });

    if (data.test1 && data.test1.faceVisible === false) {
      throw httpError(422, "Não encontrei um rosto nessa foto. Tire uma selfie de frente, com boa luz.");
    }
    if (failedTests.length === wanted.length) {
      const cfg = settled.map((x) => x.reason).find((e) => e && e.status === 500);
      if (cfg) throw cfg;
      const e = httpError(502, "Não consegui analisar sua foto agora. Tente de novo em instantes.");
      e.detail = safeDetail(settled[0].reason);
      throw e;
    }

    res.status(200).json({ status: failedTests.length ? "partial" : "ok", data, failedTests });
  } catch (err) {
    sendError(res, err);
  }
}
