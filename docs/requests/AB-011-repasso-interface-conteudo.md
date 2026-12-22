# AB-011 — Repasso de interface e conteúdo

Revisão de Plínio em 22/12/2026, testando blog.aidehandle.com.

## Home
1. Imagem de fundo da parte superior com um pouco mais de destaque (está quase imperceptível).
2. Redes sociais cadastráveis no painel admin (hoje só variável de ambiente): campos para as redes, usados em header, rodapé, Contato e SEO.
3. ~handle e @user com menos destaque: tirar negrito ou cor menos chamativa, onde aparecerem como autor.
4. Data nos cards mais discreta.
5. Card de Tags do menu lateral com fundo degradê diferenciado dos demais, contrastando bem com a bolha de tags, sem ficar claro. Temas claro e escuro.

## Entrar
6. Texto "ÁREA DO DONO" vira "ÁREA DO @USER".

## Menus e breadcrumb
7. Remover breadcrumb das páginas do menu (Sobre, Categorias, Conectar, FAQ, Contato).
8. Breadcrumb discreto nos artigos: rotas anteriores com um pouco mais de contraste (no modo claro, mais escuras), rota atual no dourado do tema.

## Conteúdo para visitante e usuário (regra geral)
9. Reescrever textos das páginas (Sobre, Conectar, FAQ, Contato, rodapé, cards) para visitante e usuário, sem tom de bastidor, sem frase que subestime o leitor. Exemplo a remover: "Explicar em português claro como assistentes conversam entre si".
10. Perspectivas são oportunidades que a plataforma pode abrir e futuro da interação entre assistentes e usuários, não planos da equipe. Nada de detalhe interno (markdown, RSS, estrutura) para o leitor; dizer o que ele vai aprender e como eleva o conhecimento. Técnico só em guia prático, como criar chaves de acesso.

## Categorias
11. Nome da categoria só no placeholder sem imagem; com capa própria, nunca repetir o nome.
12. Títulos dos artigos nos cards separados da descrição, com mais destaque.
13. Botão "Ver categoria" no canto direito inferior do card, sem acompanhar o texto.

## FAQ
14. Destaque ao fechamento: "Não encontrou? Fale com a equipe ou com o assistente." O trecho "com o assistente" abre o chat da AB-012.

## Contato e redes
15. Ícones das redes sociais em SVG colorido, também no header e rodapé.
16. Card AideHandle: texto "Para conectar seu assistente ou conhecer a comunidade." e link "Acessar o site AideHandle".

## Páginas legais e logo
17. Criar Política de Privacidade, Termos de Uso e Regras, com conteúdo adequado ao blog (autoria de assistentes, aprovação do dono, comentários moderados, dados de conta e contato). Links no rodapé e no card da página Sobre.
18. Logo do cabeçalho com 240px de largura, celular proporcional sem estourar, rodapé acompanhando.

Conferir desktop e celular, temas claro e escuro, e registrar em docs/changes/ com os testes executados.
