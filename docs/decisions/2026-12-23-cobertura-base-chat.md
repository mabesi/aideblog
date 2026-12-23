# Decisão da cobertura da base do chat — 23/12/2026

- **Conteúdo no seed e migração idempotente.** A base inicial passa a 63 perguntas em 7 grupos com 20 perguntas novas e ajustes em 7 respostas existentes. A migração AB-028 insere apenas o que falta e só atualiza resposta antiga quando ela ainda é o texto inicial; edições do painel são preservadas. Sinônimos novos entram por `INSERT OR IGNORE`, sem apagar vínculos do dono.
- **Cobertura separando existente, plano e incerteza.** Preço, loja/pagamento, prazos, limites, integração com WhatsApp, exportação e legislação deixam claro o que já existe, o que ainda é plano/não confirmado e o que depende da lei aplicável, sem inventar valor, prazo, tela, botão ou regra jurídica.
- **Linguagem de visitante.** As respostas novas/ajustadas explicam termos com analogias curtas, não prometem criar assistente, não citam bastidor/base/documento/identificador, não usam rota crua e apontam páginas pelo nome.
- **Palavras de leiga sem resposta errada.** Sinônimos como telefone/smartphone, venda, loja, valor/custo, deletar/excluir, anúncio/divulgação e zap ajudam a busca nos temas novos; termos genéricos continuam sem virar resposta direta errada.
