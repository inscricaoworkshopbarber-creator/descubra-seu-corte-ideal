// Diz ao app quais recursos estão ligados no servidor (sem expor chave nenhuma).
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const url = String(process.env.GREENN_CHECKOUT_URL || "").trim();
  res.status(200).json({
    gridEnabled: Boolean(process.env.OPENAI_API_KEY),
    checkoutUrl: /^https:\/\//.test(url) ? url : null,
  });
}
