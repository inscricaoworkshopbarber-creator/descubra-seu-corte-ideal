# Descubra seu corte ideal · Barone Academy

App de página única, mobile-first, sem cadastro e sem login. O cliente tira uma selfie e recebe:
formato do rosto, corte ideal com MATCH, segunda opção, barba ideal, cores que valorizam e a grade 4×3 com os 12 cortes.

## Estrutura

```
index.html        → app inteiro (tela inicial, com foto, analisando, resultado)
api/analyze.js    → analyzeSelfie: 3 testes em paralelo (rosto, cores, MATCH), JSON estruturado
api/grid.js       → generateGrid: descreve a aparência (inglês) + gera a imagem 4×3
api/_lib.js       → lista fixa dos 12 cortes, chamada ao Claude, validações
vercel.json       → tempo máximo das funções (grade até 120 s)
dev-server.js     → servidor local opcional
```

## Subir na Vercel (5 minutos)

1. Crie um repositório com esta pasta (ou arraste a pasta em vercel.com/new).
2. Framework: **Other**. Sem build command.
3. Em **Settings → Environment Variables**, cadastre:
   - `ANTHROPIC_API_KEY` — análise da selfie (console.anthropic.com)
   - `OPENAI_API_KEY` — imagem da grade (platform.openai.com; a conta precisa ter acesso a um modelo GPT Image (o app tenta gpt-image-2.5-flare, gpt-image-2, gpt-image-1.5 e gpt-image-1, nessa ordem))
4. Deploy. Pronto — o link já funciona no celular.

As chaves ficam só no servidor. O `index.html` não tem chave nenhuma e não tem tela de ajustes.

## Trava de acesso (venda pela Greenn)

- Sem código: a pessoa vê grátis só o formato do rosto.
- Com código válido: corte com MATCH, cores, barba/acabamento e grade.
- A checagem é feita no servidor. Cadastre na Vercel:
  - `ACCESS_CODES` — um ou mais códigos, separados por vírgula (ex.: `BARONE-7K4Q`)
  - `GREENN_CHECKOUT_URL` — link do checkout da Greenn
  - `KIT_CODES` — códigos de quem comprou o bump **Kit Cadeira Certa** (liberam o resultado completo + ficha técnica, 3 vistas e guia de 30 dias)
  - `KIT_CHECKOUT_URL` — opcional: link de compra avulsa do kit
  - `CARTELA_CODES` — códigos de quem comprou **Sua Cartela de Cores** (coloração pessoal: estação, cartela, neutros/metais, peças-chave, looks e prova virtual)
  - `CARTELA_CHECKOUT_URL` — opcional: link de compra da cartela
- O app guarda no aparelho todos os códigos que a pessoa já usou, então quem compra mais de um produto não precisa digitar de novo.
- Depois de mudar essas variáveis, faça Redeploy.

## Rodar no computador

```
cp .env.example .env.local   # preencha as duas chaves
npm run dev                  # abre em http://localhost:3000
```

Câmera frontal no celular exige HTTPS (na Vercel já é). No computador, "Tirar selfie" abre o seletor de arquivos.

## Privacidade

- A foto é reduzida no próprio celular (máx. 1024 px, JPEG 0,85) antes de enviar.
- O servidor usa a foto só durante a requisição e descarta. Nada é gravado em banco, storage ou log.
- A grade volta direto pro celular (data URL), sem ficar hospedada em lugar nenhum.

## Respostas do `/api/analyze`

```json
{ "status": "ok" | "partial", "data": { "test1": {…}, "test2": {…}, "test3": {…} }, "failedTests": [2] }
```

Com `partial`, o app mostra o banner "Parte da análise não concluiu…" e o botão **Completar análise**
reenvia só os testes que falharam (`{ image, mimeType, tests: [2] }`). Se os 3 falharem, volta um erro amigável.

Dois campos extras em relação ao briefing: `faceVisible` no Teste 1 (pra avisar quando a foto não tem rosto)
e `hex` em cada cor do Teste 2 (pra pintar a bolinha colorida).

## Custos aproximados por uso

- Análise: 3 chamadas de visão por selfie.
- Grade: 1 chamada de visão + 1 imagem 1536×1024 em qualidade média. É o item mais caro — por isso é opcional.
