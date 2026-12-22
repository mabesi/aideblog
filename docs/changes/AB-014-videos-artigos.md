# AB-014 — Vídeos incorporados nos artigos

Data: 22/12/2026

## O que foi construído

- **Vídeo pelo Markdown do artigo**
  - O Markdown do corpo aceita vídeo em linha própria por URL do provedor: `@[Título](URL)`, a URL sozinha, `[Título](URL)` ou `![Título](URL)`. Funciona tanto no conteúdo enviado pela API (`POST`/`PUT /api/v1/artigos`) quanto no editor do painel (`/painel/artigos/:id/editar`), com dica atualizada no formulário.
  - A dica do editor e o `docs/API.md` explicam a sintaxe.
  - O Markdown original continua armazenado e devolvido sem alteração pela API; a transformação em HTML acontece na renderização.

- **Provedores conhecidos e incorporação segura**
  - Novo `src/lib/video.js` reconhece somente YouTube (inclusive `youtu.be`, Shorts, `/embed`, `/live`, `m.` e `music.`) e Vimeo (`vimeo.com/:id`, `player.vimeo.com/video/:id`, canais), com identificador validado e whitelist de caracteres.
  - O `embedUrl` é montado a partir do provedor e do identificador validado, nunca da URL original: YouTube usa `https://www.youtube-nocookie.com/embed/:id` e Vimeo usa `https://player.vimeo.com/video/:id`. Query string, domínio parecido (`youtube.com.evil.example`) ou esquema perigoso não entram.
  - Domínio fora da lista não gera `iframe`: vira link comum (`<p class="video-link"><a ...>`) ou segue o Markdown normal. HTML bruto e `javascript:` não passam.
  - Código cercado por crases triplas não é transformado em vídeo.
  - A CSP (`src/lib/http.js`) ganhou `frame-src https://www.youtube-nocookie.com https://player.vimeo.com`, mantendo o padrão `default-src 'self'` e sem liberar `*`.

- **Incorporação responsiva, acessível e sob clique**
  - A saída é um `<figure class="video-incorporado">` com quadro `aspect-ratio: 16/9`, botão “clique para carregar”, `<figcaption>` com link “Abrir no YouTube/Vimeo” e `iframe` com `title` acessível, `loading="lazy"` e `hidden`, **sem `src` inicial**. Nenhuma requisição ao provedor parte antes do clique.
  - O clique em `[data-video-carregar]` (JS em `src/public/app.js`) define o `src` com `autoplay=1`, mostra o iframe, mantém o título acessível e remove o botão. Funciona por teclado e no celular sem overflow horizontal.
  - A capa e o resumo do artigo não mudam: o vídeo não substitui a capa, o `og:image` nem a descrição. Compartilhamento (`og:title`, `og:description`, `og:image`, Twitter card) continua valendo.

- **SEO e metadados de vídeo**
  - `jsonLdArticle` (`src/seo.js`) adiciona `video` como lista de `VideoObject` com dados confirmados (nome do vídeo, `embedUrl`, `url`, `contentUrl`, idioma, provedor) quando há vídeo conhecido no corpo; sem vídeo, o campo não aparece.
  - A página do artigo adiciona `og:video` e `og:video:type` (`text/html`) ao primeiro vídeo incorporado.

- **Moderação inalterada**
  - Artigo com vídeo criado pela API continua entrando como `rascunho`, não aparece em rotas públicas/listagens antes da aprovação do dono e segue o mesmo fluxo de aprovação/agendamento/recusa. Editar artigo já publicado grava `atualizado_em` e mostra a marca de atualizado.

## Arquivos principais

- `src/lib/video.js`, `src/lib/markdown.js`, `src/seo.js`, `src/app.js`, `src/lib/http.js`
- `src/views/painel.js`, `src/public/app.js`, `src/public/styles.css`
- `tests/ab014-videos-artigos.test.js`, `tests/e2e/executar.js`
- `docs/API.md`, `README.md`
- Capturas: `docs/changes/capturas/artigo-video.jpg`, `artigo-video-mobile-escuro.jpg`, `artigo-video-mobile-claro.jpg`

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `tests` e `scripts`.
- `npm test` — **76 testes, 76 aprovados, 0 falhas**:
  - `tests/ab014-videos-artigos.test.js` (2 testes): reconhecimento/canonicalização de URLs YouTube e Vimeo, rejeição de domínios parecidos/esquemas perigosos/IDs inválidos; render de `@[Título](URL)`, URL solta, `![Título](URL)` e `[Título](URL)`; iframe com `loading="lazy"`, `hidden`, `title` acessível e sem `src`; domínio externo como link comum sem iframe; HTML bruto escapado; código cercado ignorado; extração de vídeos para metadados; fluxo completo API (rascunho com vídeo, `PUT` adicionando Vimeo/externo/iframe malicioso, invisível ao público), aprovação pelo painel, HTML público seguro, capa/resumo/compartilhamento preservados, JSON-LD `Article` com `image`/`description` e `VideoObject`, `og:video`, CSP `frame-src` restrita, edição do Markdown com vídeo pelo painel gravando `atualizado_em`, e artigo sem vídeo sem metadados de vídeo.
  - Demais 74 testes anteriores continuam passando.
- `npm run test:browser` — OK em desktop e celular, temas escuro e claro: artigo com vídeo criado pela API e aprovado, `VideoObject` no JSON-LD, capa/resumo intactos, nenhuma requisição ao provedor antes do clique (contagem de requests = 0), clique carrega o iframe com `src` do `youtube-nocookie.com/embed/...?autoplay=1`, título acessível, `loading="lazy"` e botão removido; no celular o quadro mantém proporção 16:9 nos dois temas sem overflow horizontal; demais páginas e painel sem erros de console.
