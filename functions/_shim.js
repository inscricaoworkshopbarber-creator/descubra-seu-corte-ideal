// Garante process.env antes de os módulos de /api serem avaliados (Cloudflare Workers).
globalThis.process = globalThis.process || { env: {} };
globalThis.process.env = globalThis.process.env || {};
