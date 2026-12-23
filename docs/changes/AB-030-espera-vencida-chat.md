# AB-030 — Espera vencida não bloqueia o chat

Data: 23/12/2026

## Comportamento implementado

- **Cooldown vencido é removido na leitura (`src/services/chat.js`):**
  - Antes de montar a tentativa da pergunta, o chat varre as esperas de grupo e de candidato; qualquer espera com `bloqueadoAte <= agora` é apagada do mapa em memória e o candidato fica disponível na ordem original, sem reiniciar o serviço.
  - Troca de base ou de configuração não ressuscita espera vencida: a atualização de base preserva timestamps antigos (que são limpos na leitura) e uma configuração nova usa mapas vazios.

- **Rechecagem de espera vencendo em até 30 s:**
  - Se algum candidato está disponível, os disponíveis são tentados normalmente na ordem declarada e os que estão em espera ativa são pulados.
  - Se todos os candidatos estiverem em espera, mas algum vencer em até 30 s (inclusive já vencido), esse candidato é rechecado antes de declarar indisponibilidade, na ordem original. Se responder, a resposta é entregue; se falhar, a espera é atualizada conforme o erro.
  - Erro temporário continua com espera curta (1 minuto) e não derruba o chat inteiro quando outro grupo já voltou a responder; quando todos estão em espera, a janela de 30 s permite rechecar o temporário perto de vencer.

- **Sucesso limpa esperas do candidato e do grupo:**
  - Qualquer resultado `ok` (resposta de modelo, resposta direta da base ou `SEM_RESPOSTA` com evidência que decide seguir) remove imediatamente a espera daquele candidato (`cooldowns`) e a espera do grupo dele (`grupoCooldowns`), sem tocar nas esperas individuais de outros candidatos.
  - Um bloqueio de grupo novo (cota de conta/provedor ou configuração/autenticação inválida) continua pulando os demais modelos daquele grupo na mesma pergunta.

- **Resposta direta e indisponibilidade final:**
  - Com todos os modelos em espera (ativa ou rechecável), resposta direta da base continua respondendo direto, sem erro de cota e sem chamar modelo.
  - Indisponibilidade final só acontece depois de esgotar candidatos disponíveis e rechecáveis; a mensagem pública continua acolhedora, sem “limite do provedor”, provedor, modelo, prazo ou contagem regressiva, e a interface mantém campo/botão habilitados com “Tentar de novo”.
  - O limite interno por visitante continua existindo separado da cota de provedor; a interface não o transforma em contagem regressiva nem desabilita os campos.

- **Log interno mínimo:**
  - `Chat: grupo G modelo N - espera_ativa.` para candidato/grupo pulado por espera ativa.
  - `Chat: grupo G modelo N - espera_vencida_rechecada.` ao tentar candidato cuja espera venceu na leitura ou foi rechecada por vencer em até 30 s.
  - `Chat: grupo G modelo N - sucesso_pos_rechecagem.` quando a tentativa rechecada responde.
  - Os logs não incluem chave, pergunta, texto da base, nome de modelo ou provedor.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **153 testes, 153 aprovados, 0 falhas**:
  - Novo `tests/ab030-espera-vencida-chat.test.js` (6 testes): cooldown vencido removido na leitura, rechecado e responde sem reiniciar, com logs distinguindo rechecagem e sucesso; todos em espera ativa devolvem indisponibilidade acolhedora uma única vez sem martelar provedores e com log de espera ativa; resposta direta da base funciona com todos em espera; erro temporário rechecado na janela curta e sucesso limpando espera de candidato e de grupo; troca de base e de configuração não ressuscita espera vencida; regressão AB-026/AB-027 de cota, `SEM_RESPOSTA` com evidência subindo e sem evidência encerrando no candidato.
  - `tests/ab029-chat-em-partes.test.js` ganhou o caso da emenda de segmento/resposta truncada (6 testes no total), e a suíte anterior segue verde.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, home, categorias, FAQ, chat com respostas diretas/links/contexto/fallback/limite/partes, artigos, perfis, painel, moderação e contato.

## Limitações encontradas

- As esperas continuam em memória por processo/servidor; reiniciar limpa tudo e não há compartilhamento entre réplicas. A rechecagem de 30 s é uma janela local do processo.
- A mensagem final de indisponibilidade sintetizada quando todos apenas aguardam usa o menor estado ativo conhecido; valores técnicos de `espera_segundos`/`Retry-After` continuam no contrato de API quando aplicáveis, mas não são exibidos como contagem regressiva na interface.
- Nenhuma publicação em produção, alteração de `.env`/chaves/grupos/modelos, base de conteúdo, interface em partes ou pacote `ragmotor` foi feita neste bloco.
