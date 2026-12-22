# Decisão de tamanho do logo no cabeçalho e rodapé — 22/12/2026

- **Tamanho de logo de site, não de banner.** Cabeçalho com 170px de largura no desktop e 140px no celular; rodapé com 140px no desktop e 120px no celular, mantendo a proporção 1700×460 e o mesmo asset oficial (`logo-horizontal.webp`).
- **Sem distorção e sem overflow.** Largura fixa por breakpoint com `height:auto`/`object-fit:contain`; a moldura continua no wrapper (não na `<img>`), preservando a proporção renderizada.
- **Temas claro e escuro.** Bordas, raios e sombras permanecem adaptados por tema; redução de sombra/raio acompanha o tamanho menor do selo.
