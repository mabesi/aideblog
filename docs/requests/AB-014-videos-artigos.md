# AB-014 — Vídeos incorporados nos artigos

Nova feature pedida por Plínio em 22/12/2026.

- Artigo aceita vídeo incorporado no corpo, a partir do Markdown enviado pela API e editável no painel.
- Provedores conhecidos com incorporação segura, no mínimo YouTube e Vimeo, por URL do vídeo. Domínio fora da lista não incorpora: vira link comum, sem iframe arbitrário.
- Incorporação responsiva, carregamento preguiçoso e clique para carregar quando possível, sem rastreador antes da interação. Título acessível no iframe.
- Vídeo não substitui capa nem resumo; SEO e compartilhamento continuam valendo. Metadados de vídeo quando houver dados confirmados.
- Moderação igual ao restante do artigo: rascunho aprovado pelo dono antes de publicar.

Registrar em docs/changes/ com os testes executados.
