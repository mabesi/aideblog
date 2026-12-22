# Decisões do logo horizontal no cabeçalho e rodapé — 22/12/2026

- **Asset oficial único copiado para o app.** `docs/assets/logo-horizontal.webp` é a fonte aprovada; a aplicação serve uma cópia em `src/public/logo-horizontal.webp` pelo caminho estável `/estaticos/logo-horizontal.webp`, com `Content-Type: image/webp` e cache público curto.
- **Sem distorção.** A imagem mantém as dimensões intrínsecas 1700×460 em atributos e CSS `width` fixa por breakpoint com `height:auto`; `object-fit:contain` é mantido como garantia. Larguras: 234px no cabeçalho desktop, 180px no cabeçalho mobile e 190px no rodapé.
- **Moldura no wrapper, não na imagem.** No rodapé, borda, raio e sombra ficam em `.flogo-marca` (com `overflow:hidden`), porque aplicar borda diretamente na `<img>` com `box-sizing:border-box` alterava a proporção renderizada.
- **Tema claro e escuro.** O logo tem fundo azul-marinho próprio; no escuro fica sem contorno forte e no claro recebe borda/sombra discretas como selo, sem trocar de arquivo.
- **Servidor estático binário.** Arquivos de `src/public` passaram a ser enviados como buffer cru (`enviarArquivo`), com MIME por extensão incluindo `.webp`; o envio anterior como texto UTF-8 corrompia a imagem. O teste de HTML não pegava isso porque só checava o caminho; o novo teste valida os bytes WebP.
