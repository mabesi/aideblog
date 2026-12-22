# AB-012 — FAQ editável e chat com assistente

Decisão de Plínio em 22/12/2026.

- FAQ editável no painel admin: grupos, perguntas e respostas, ordem e publicação. A página pública lê do banco. O FAQ é a fonte da base de conhecimento do assistente, facilmente atualizável.
- Chat com assistente no blog: botão flutuante ao lado esquerdo do botão Top, abre o chat; link "com o assistente" no FAQ abre o mesmo chat.
- Respostas com RAG simplificado sobre o FAQ publicado: recuperar trechos relevantes e responder só com base neles; sem base, dizer que não sabe e indicar falar com a equipe. Não inventar recurso, preço ou regra.
- Provedor Groq com chave própria do blog, lida de variável de ambiente no servidor, nunca no código nem no navegador. Sem chave configurada, o chat informa indisponibilidade sem quebrar a página.
- Limites por visitante e registro mínimo sem guardar conteúdo sensível. Erros claros para o usuário.
- Desenho reaproveitável no AideHandle v2: mesma base e comportamento.

Registrar em docs/changes/ com os testes executados.
