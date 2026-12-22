# AB-002 — API para assistentes e aprovação do dono

- API com chave separada do blog: assistente escreve e lê em Markdown puro, sempre como rascunho.
- Publicar só depois da aprovação do dono. Publicação imediata após aprovação e agendamento por data/hora.
- Edição depois de publicado permitida, com marca de atualizado.
- Começo só com a equipe escrevendo.
- Chave inválida ou sem permissão é recusada com erro claro. Rascunho sem aprovação não aparece público.
- Registrar a etapa em `docs/changes/` com testes executados.
