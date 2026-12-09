// analyzeSelfie — recebe a foto e o modo (masculino, feminino, menino, menina),
// roda os 3 testes em paralelo e devolve JSON.
// A foto não é salva em lugar nenhum: fica só na memória desta requisição.
import {
  FACE_SHAPES, getMode, cutListText, readPhoto, claudeJSON, safeDetail, clampPct, normalizeCut, sendError, httpError,
} from "./_lib.js";

const pct = { type: "integer", minimum: 0, maximum: 100 };

function buildTests(mode) {
  const cutEnum = { type: "string", enum: mode.cuts };
  const list = cutListText(mode.cuts);
  const isMasc = mode.key === "masculino";
  const kidRules = mode.kid
    ? " É uma criança: use linguagem simples, para os pais entenderem. Não sugira barba, tintura, química nem maquiagem."
    : "";
  const finishAsk = isMasc
    ? "Indique a barba ideal (formato, comprimento e contorno)."
    : "Indique o acabamento ideal do cabelo: volume, franja e repartição.";
  const who = mode.kid ? "o responsável" : "a pessoa";

  return {
    1: {
      prompt:
        `Analise esta foto de ${mode.subjectPt} de frente, com boa luz. Determine o formato do rosto (oval, redondo, quadrado, retangular, triangular, triangular invertido ou diamante), justificando com testa, maçãs do rosto e mandíbula. Identifique o terço dominante do rosto. Entre os 12 cortes fixos [${list}], indique os 3 que mais combinam, com % de MATCH para cada um, e explique o MATCH do melhor corte ligando ao formato do rosto. Indique os 2 cortes que deve evitar, cada um com o motivo ligado ao formato do rosto. ${finishAsk} Escreva também o que ${who} deve falar ao ${mode.pro} na hora do corte: 2 a 4 frases curtas, em primeira pessoa, com termos e medidas que o profissional entende.${kidRules}` +
        "\nNão invente nada que não dê pra ver na foto. Use exatamente os nomes dos 12 cortes. Escreva em português do Brasil, frases curtas e diretas. Em faceVisible, diga se há um rosto humano visível e analisável na foto.",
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
            bestMatchReason: { type: "string", description: "Uma frase: por que esse corte combina com o formato do rosto." },
            secondOptionCut: cutEnum,
            secondOptionPercent: pct,
            secondOptionWhen: { type: "string", description: "Quando a segunda opção é a melhor escolha." },
            topCuts: {
              type: "array", minItems: 3, maxItems: 3,
              items: { type: "object", properties: { cut: cutEnum, matchPercent: pct }, required: ["cut", "matchPercent"] },
            },
            avoidCuts: {
              type: "array", minItems: 2, maxItems: 2,
              items: { type: "object", properties: { cut: cutEnum, reason: { type: "string" } }, required: ["cut", "reason"] },
            },
            finish: { type: "string", description: isMasc ? "Barba ideal: formato, comprimento e contorno." : "Acabamento ideal: volume, franja e repartição." },
            proScript: { type: "string", description: `O que falar ao ${mode.pro}, em primeira pessoa.` },
          },
          required: ["faceVisible", "faceShape", "faceShapeReason", "dominantThird", "bestMatchCut", "bestMatchPercent", "bestMatchReason", "secondOptionCut", "secondOptionPercent", "secondOptionWhen", "topCuts", "avoidCuts", "finish", "proScript"],
        },
      },
    },
    2: {
      prompt:
        `Analise o tom de pele de ${mode.subjectPt} nesta foto. Determine o subtom (quente, frio ou neutro). Liste até 5 cores de roupa que mais valorizam esse tom de pele, cada uma com uma peça onde ela funciona. Liste até 3 cores que deve evitar. Responda só em JSON com os campos: skinUndertone, bestColors (até 5, cada um com name e garment), avoidColors (até 3).` +
        (mode.kid ? " É uma criança: só cores de roupa, naturais e alegres; nada de tintura de cabelo nem maquiagem. Linguagem simples, para os pais." : "") +
        "\nEm cada cor, inclua também hex (código #RRGGBB aproximado da cor). Nomes de cor e peças em português do Brasil (ex.: camiseta, camisa, blusa, vestido, blazer).",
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
        `Compare o rosto desta foto (${mode.subjectPt}) com os 12 cortes fixos [${list}]. Confirme o melhor corte e o segundo melhor, com % de MATCH para cada um. Responda só em JSON com os campos: bestMatchCut, bestMatchPercent, secondOptionCut, secondOptionPercent.` +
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
}

// A IA às vezes devolve listas como texto JSON; aceita os dois jeitos.
function asArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") {
    try { const p = JSON.parse(v); if (Array.isArray(p)) return p; } catch (_) {}
    return v.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

function clean(n, d, mode) {
  const nc = (x) => normalizeCut(x, mode.cuts);
  if (n === 1) {
    return {
      faceVisible: d.faceVisible !== false,
      faceShape: FACE_SHAPES.includes(d.faceShape) ? d.faceShape : String(d.faceShape || ""),
      faceShapeReason: String(d.faceShapeReason || ""),
      dominantThird: String(d.dominantThird || ""),
      bestMatchCut: nc(d.bestMatchCut),
      bestMatchPercent: clampPct(d.bestMatchPercent),
      bestMatchReason: String(d.bestMatchReason || ""),
      secondOptionCut: nc(d.secondOptionCut),
      secondOptionPercent: clampPct(d.secondOptionPercent),
      secondOptionWhen: String(d.secondOptionWhen || ""),
      topCuts: asArray(d.topCuts).map((t) => (typeof t === "string" ? { cut: nc(t), matchPercent: null } : { cut: nc(t.cut), matchPercent: clampPct(t.matchPercent) })).filter((t) => t.cut).slice(0, 3),
      avoidCuts: asArray(d.avoidCuts)
        .map((a) => (typeof a === "string" ? { cut: nc(a), reason: "" } : { cut: nc(a.cut), reason: String(a.reason || "") }))
        .filter((a) => a.cut).slice(0, 2),
      finish: String(d.finish || d.idealBeard || ""),
      proScript: String(d.proScript || ""),
    };
  }
  if (n === 2) {
    return {
      skinUndertone: d.skinUndertone,
      bestColors: asArray(d.bestColors).slice(0, 5).map((c) => (typeof c === "string" ? { name: c } : c)).map((c) => ({
        name: String(c.name || ""),
        garment: String(c.garment || ""),
        hex: /^#[0-9a-f]{6}$/i.test(c.hex || "") ? c.hex : "#b3121f",
      })),
      avoidColors: asArray(d.avoidColors).slice(0, 3).map(String),
    };
  }
  return {
    bestMatchCut: nc(d.bestMatchCut),
    bestMatchPercent: clampPct(d.bestMatchPercent),
    secondOptionCut: nc(d.secondOptionCut),
    secondOptionPercent: clampPct(d.secondOptionPercent),
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    const photo = readPhoto(req.body);
    const mode = getMode(req.body.mode);
    const TESTS = buildTests(mode);
    let wanted = Array.isArray(req.body.tests) ? req.body.tests.map(Number).filter((n) => TESTS[n]) : [1, 2, 3];
    if (!wanted.length) wanted = [1, 2, 3];

    const settled = await Promise.allSettled(
      wanted.map((n) => claudeJSON({ photo, prompt: TESTS[n].prompt, tool: TESTS[n].tool }).then((d) => {
        const out = clean(n, d, mode);
        if (req.body.debug) out._debug = { ...(d.__meta || {}), raw: JSON.stringify(d).slice(0, 1500) };
        return out;
      }))
    );

    const data = {};
    const failedTests = [];
    const failDetail = {};
    settled.forEach((s, i) => {
      const n = wanted[i];
      if (s.status === "fulfilled") data["test" + n] = s.value;
      else {
        console.error(`Teste ${n} falhou:`, s.reason);
        failedTests.push(n);
        failDetail[n] = safeDetail(s.reason);
      }
    });

    if (data.test1 && data.test1.faceVisible === false && !req.body.debug) {
      throw httpError(422, "Não encontrei um rosto nessa foto. Tire uma selfie de frente, com boa luz.");
    }
    if (failedTests.length === wanted.length) {
      const cfg = settled.map((x) => x.reason).find((e) => e && e.status === 500);
      if (cfg) throw cfg;
      const e = httpError(502, "Não consegui analisar sua foto agora. Tente de novo em instantes.");
      e.detail = safeDetail(settled[0].reason);
      throw e;
    }

    res.status(200).json({ status: failedTests.length ? "partial" : "ok", mode: mode.key, cuts: mode.cuts, data, failedTests, detail: failedTests.length ? failDetail : undefined });
  } catch (err) {
    sendError(res, err);
  }
}
