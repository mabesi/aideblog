# AB-030 — Espera vencida não bloqueia o chat

## Contexto

Em 23/12/2026 a Mei Lin travou no chat com os três grupos de provedores em espera interna ao mesmo tempo: Groq e OpenRouter por cota, DeepSeek por erro temporário. Testando direto, Groq e DeepSeek já respondiam, mas o chat continuava segurando as esperas e só destravou recriando o serviço. Na bateria seguinte, de 59 perguntas, limite e erro apareceram já na largada, com campo desabilitado.

Este bloco trata da espera interna dos candidatos do AB-026/AB-027. Não trata de conteúdo da base, interface em partes nem do pacote ragmotor.

## Objetivo

Espera vencida ou desatualizada nunca bloqueia o chat. Antes de declarar indisponibilidade, o sistema recheca candidatos cuja espera já venceu ou está perto de vencer, e pergunta de resposta direta nunca cai em erro de cota.

## Regras obrigatórias

1. Cooldown vencido é removido na leitura, sem precisar reiniciar o serviço.
2. Se todos os candidatos estiverem em espera, mas algum tiver espera vencida ou vencendo em até 30 segundos, tentar esse candidato antes de declarar indisponibilidade.
3. Erro temporário tem espera curta e não pode, sozinho, derrubar o chat inteiro quando outro grupo já voltou a responder.
4. Sucesso de um candidato limpa a espera dele e do grupo dele imediatamente.
5. Pergunta com resposta direta da base responde direto mesmo com todos os modelos em espera, sem erro de cota e sem desabilitar a conversa.
6. Indisponibilidade final só depois de tentar todos os candidatos disponíveis e os vencidos rechecáveis. Mensagem acolhedora, sem “limite do provedor”, sem contagem regressiva como bastidor e com tentar de novo.
7. Log interno distingue espera ativa, espera vencida rechecada e sucesso após rechecagem, sem chave, pergunta ou texto da base.
8. Nenhuma espera pode ficar presa por relógio, cache de configuração ou troca de base. Trocar base ou configuração não ressuscita espera vencida.
9. Limite interno por visitante continua existindo, mas não pode ser confundido com cota de provedor nem bloquear resposta direta já disponível na mesma conversa além do limite combinado.

## Testes obrigatórios

1. Todos em espera, um vencido: recheca e responde sem reiniciar.
2. Todos em espera ativa: indisponibilidade acolhedora uma única vez, sem bastidor.
3. Resposta direta com todos os modelos em espera: responde direto.
4. Erro temporário seguido de sucesso no mesmo candidato após a espera curta: limpa a espera.
5. Sucesso limpa espera do candidato e do grupo.
6. Troca de base/configuração não ressuscita espera vencida.
7. Regressão AB-026/AB-027: cota sobe, sem resposta com evidência sobe, sem evidência para.

Rodar a suíte completa e registrar o total de testes verdes no bloco de mudanças.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar grupos, modelos, chaves ou `.env`.
- Não alterar base de conteúdo, interface em partes ou ragmotor.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-030-espera-vencida-chat.md`, com comportamento implementado e testes executados.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
