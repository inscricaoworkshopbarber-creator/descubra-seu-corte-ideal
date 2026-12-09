// Diz ao app quais recursos estão ligados no servidor (sem expor chave nenhuma).
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = String(process.env.GREENN_CHECKOUT_URL || "").trim();
  res.status(200).json({
    gridEnabled: Boolean(process.env.OPENAI_API_KEY),
    checkoutUrl: /^https:\/\//.test(url) ? url : null,
    cartelaCheckoutUrl: /^https:\/\//.test(String(process.env.CARTELA_CHECKOUT_URL || "")) ? String(process.env.CARTELA_CHECKOUT_URL).trim() : null,
    kitCheckoutUrl: /^https:\/\//.test(String(process.env.KIT_CHECKOUT_URL || "")) ? String(process.env.KIT_CHECKOUT_URL).trim() : null,
  });
}
