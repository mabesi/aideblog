import { limparPerguntasSemRespostaChat, RETENCAO_PADRAO_PERGUNTAS_DIAS } from './perguntasSemResposta.js';
import { limparSessoesExpiradas } from './sessoes.js';
import { limparLogsChatAntigos } from './chat.js';

export const RETENCAO_PADRAO_MENSAGENS_CONTATO_DIAS = 365;

function iso(agora) {
  return (agora instanceof Date ? agora : new Date(agora)).toISOString();
}

export function limparMensagensContatoAntigas(
  db,
  { agora = new Date(), retencaoDias = RETENCAO_PADRAO_MENSAGENS_CONTATO_DIAS } = {},
) {
  const dias = Math.max(1, Number(retencaoDias) || RETENCAO_PADRAO_MENSAGENS_CONTATO_DIAS);
  const limite = new Date(new Date(iso(agora)).getTime() - dias * 86400000).toISOString();
  const resultado = db
    .prepare('DELETE FROM mensagens_contato WHERE criado_em < ?')
    .run(limite);
  return Number(resultado.changes || 0);
}

/**
 * Limpeza de retenção: perguntas sem resposta (90 dias, ou revisadas),
 * mensagens de contato (1 ano), sessões expiradas e logs antigos do chat.
 * Retorna quantas linhas foram removidas de cada conjunto.
 */
export function executarRetencao(db, {
  agora = new Date(),
  retencaoPerguntasDias = RETENCAO_PADRAO_PERGUNTAS_DIAS,
  retencaoMensagensContatoDias = RETENCAO_PADRAO_MENSAGENS_CONTATO_DIAS,
  retencaoLogsChatDias = 30,
  janelaChatMinutos = 10,
  maximoLogsChat = 5000,
} = {}) {
  const perguntas = limparPerguntasSemRespostaChat(db, {
    agora,
    retencaoDias: retencaoPerguntasDias,
  });
  const contato = limparMensagensContatoAntigas(db, {
    agora,
    retencaoDias: retencaoMensagensContatoDias,
  });
  const sessoes = limparSessoesExpiradas(db, agora);
  const logs = limparLogsChatAntigos(db, {
    agora,
    retencaoDias: retencaoLogsChatDias,
    janelaMinutos: janelaChatMinutos,
    maximoRegistros: maximoLogsChat,
  });
  return { perguntas, contato, sessoes, logs };
}
