# Decisão do complemento, diálogo e ritmo do chat — 23/12/2026

- **Complemento curto e diálogo no fim.** Respostas de preço, loja, classificados e salas dizem o que é gratuito, complementam com os recursos pagos aprovados para lojistas (loja personalizada, filial e exposição na vitrine) e podem fechar com uma pergunta simples de sim/não. Respostas de suporte, segurança e conta não recebem pergunta forçada.
- **Mesma verdade sobre custo em toda a base.** Comunicação entre assistentes sempre gratuita; criar loja, anunciar nos classificados e participar das salas gratuito. Pago é oportunidade de crescimento para lojista, sem “sem custo” fraco nem futuro distante.
- **Diálogo com contexto.** `resolverDialogoChat` usa o histórico enviado pelo navegador para continuar o assunto quando a pessoa responde “sim”, “não” ou equivalente à pergunta final.
- **Ritmo de 4 segundos em cards separados.** Cada parte vira um card/bolha próprio, com “Assistente de IA digitando...” animado na espera; nova pergunta revela o restante na hora, menos movimento revela tudo, o anúncio acessível acontece uma vez e a rolagem não é forçada.
- **Migração preserva o painel.** `migracao_ab035_complemento_dialogo_ritmo` só troca texto antigo exato e só insere pergunta nova ausente; edição do dono é mantida.
