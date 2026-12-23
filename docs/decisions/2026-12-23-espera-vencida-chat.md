# Decisão da espera vencida do chat — 23/12/2026

- **Limpeza e rechecagem oportunista.** Cooldown vencido é removido na leitura; se todos os candidatos estiverem em espera e algum vencer em até 30 s, ele é rechecado antes de declarar indisponibilidade. Troca de base/configuração preserva timestamps antigos ou usa mapas novos, nunca ressuscita espera vencida.
- **Sucesso limpa candidato e grupo.** Qualquer resposta `ok` apaga a espera do candidato e do grupo dele imediatamente; bloqueios novos de grupo continuam pulando os demais membros na mesma pergunta.
- **Direto sempre disponível e indisponibilidade só no fim.** Resposta direta da base funciona mesmo com todos os modelos em espera. A indisponibilidade final só vem depois de esgotar disponíveis e rechecáveis, com mensagem acolhedora sem bastidor/contagem e interface sem bloqueio de campo; limite interno do visitante continua separado de cota de provedor.
- **Log interno observável.** Logs mínimos distinguem `espera_ativa`, `espera_vencida_rechecada` e `sucesso_pos_rechecagem`, sem chave, pergunta, texto da base ou nome de modelo/provedor.
