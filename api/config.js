// Diz ao app quais recursos estão ligados no servidor (sem expor chave nenhuma).
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({ gridEnabled: Boolean(process.env.OPENAI_API_KEY) });
}
