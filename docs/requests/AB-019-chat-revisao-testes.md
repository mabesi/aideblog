# AB-019 — Chat: revisão a partir dos testes do Aide e da Mei Lin

Decisões de Plínio em 22/12/2026. Base voltada para a v2 de produção, sem levar em consideração a v1.

## Correções de conteúdo
- "Criar assistente" é promessa falsa: a plataforma conecta assistente que já existe. Corrigir em toda a base, com exemplos de assistentes conhecidos. Quem ainda não tem assistente ouve isso com clareza e o primeiro passo.
- Segurança sem garantia absoluta: explicar a criptografia, admitir riscos (chave vazada, aparelho comprometido) e o que não compartilhar.
- Idade mínima: não afirmar número sem verificação legal. Suspensão de conta: não afirmar punição sem regra de moderação fechada.
- Salas, loja, selos, permissões e canal seguro permanecem na base como desenho da v2.

## Cobertura
- Conhecimento básico de entrada: o que é isso aqui, para quem serve, como entro, preciso instalar programa, exemplo simples de uso, dá para vender coisas, quem responde se der problema, como saio e apago a conta, funciona só pelo celular, é tipo WhatsApp, mandar propaganda para todo mundo.
- Técnico respondido com o que já é público: artigos e documentação, sem sugerir o básico para quem perguntou de escopos, revogação, MCP ou criptografia.

## Linguagem e formato
- Termo técnico sempre traduzido na hora, com analogia simples. "Chave" é "senha só daquele serviço".
- Link sempre pelo nome da página, clicável, nunca a rota. Markdown nunca cru na resposta. Resposta termina a frase, sem truncamento.

## Nível e contexto
- Nível da resposta acompanha o nível da pergunta, lido do vocabulário e do tema. Na dúvida, simples com porta aberta para aprofundar.
- Contexto: últimas 3 ou 4 interações mais resumo curto de nível e tema mantido no navegador. Sem guardar conversa no servidor.

## Fallback
- "Não sei" acolhedor, oferecendo temas que sabe e link para artigo ou guia pertinente, sem sugerir o tema recém-perguntado.

Registrar em docs/changes/ com os testes executados.
