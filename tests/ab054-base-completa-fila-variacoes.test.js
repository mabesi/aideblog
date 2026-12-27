import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  montarBaseChat, montarBaseConhecimentoChat, versaoBaseConhecimentoChat,
} from '../src/services/chat.js';
import { versaoBaseFaq, montarFaqPublicoJson, listarFaqAdmin } from '../src/services/faq.js';
import { criarChaveApi, criarChaveServico } from '../src/services/chaves.js';
import { criarSinonimoChat, excluirSinonimoChat } from '../src/services/sinonimos.js';
import { atualizarArtigo, criarArtigoRascunho, aprovarArtigo, excluirArtigo } from '../src/services/artigos.js';
import {
  listarPerguntasSemRespostaChat, registrarPerguntaSemRespostaChat,
} from '../src/services/perguntasSemResposta.js';
import {
  listarVariacoesFaq, adicionarVariacaoFaq, excluirVariacaoFaq,
} from '../src/services/variacoesFaq.js';

async function iniciarModeloFalso(resposta = 'SEM_RESPOSTA') {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      try { estado.chamadas.push(JSON.parse(corpo)); } catch { estado.chamadas.push({}); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }] }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/v1`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

function envModelo(modelo) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-ab054',
    MODEL_API_KEY: 'segredo_ab054',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    CHAT_LIMITE_POR_VISITANTE: '50',
  };
}

function auth(chave) {
  return { Authorization: `Bearer ${chave}` };
}

async function csrfDe(cliente, caminho) {
  const r = await cliente.get(caminho);
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error(`CSRF não encontrado em ${caminho} (${r.status})`);
  return m[1];
}

test('AB-054: chave de serviço é criada no painel, separada da chave de assistente, e protege base e fila', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const ids = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)]));
    const donos = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)]));
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');

    const pagina = await dono.get('/painel/chaves');
    assert.equal(pagina.status, 200);
    assert.match(pagina.texto, /Chaves de serviço \(AideHandle\)/);
    assert.match(pagina.texto, /action="\/painel\/chaves\/servico"/);
    assert.match(pagina.texto, /GET \/api\/v1\/base/);
    assert.match(pagina.texto, /POST \/api\/v1\/perguntas-sem-resposta/);
    const csrf = pagina.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const vazio = await dono.postForm('/painel/chaves/servico', { _csrf: csrf, nome: '' });
    assert.equal(vazio.status, 422);
    assert.match(vazio.texto, /Informe um nome para a chave de serviço\./);

    const criada = await dono.postForm('/painel/chaves/servico', { _csrf: csrf, nome: 'AideHandle base E2E' });
    assert.equal(criada.status, 201);
    assert.match(criada.texto, /Chave de serviço “AideHandle base E2E” criada/);
    assert.match(criada.texto, /entregue por caminho seguro/);
    const chaveServico = criada.texto.match(/id="chave-servico-completa">(as_[a-f0-9]+)</)[1];
    const registro = amb.db.prepare("SELECT * FROM chaves_servico WHERE nome = 'AideHandle base E2E'").get();
    assert.ok(registro);
    assert.equal(registro.prefixo, chaveServico.slice(0, 10));
    assert.notEqual(registro.chave_hash, chaveServico);
    assert.equal(registro.permissoes, 'base:ler,fila:escrever');
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM api_chaves').get().n, 0, 'chave de serviço não vira chave de assistente');

    const depois = await dono.get('/painel/chaves');
    assert.doesNotMatch(depois.texto, new RegExp(chaveServico), 'chave completa não aparece de novo');
    assert.match(depois.texto, /AideHandle base E2E/);
    assert.match(depois.texto, /action="\/painel\/chaves\/servico\/\d+\/revogar"/);
    assert.match(depois.texto, /data-confirm="Revogar a chave de serviço “AideHandle base E2E”\?/);

    // Sem chave, chave inválida e chave de assistente não recebem dados.
    const semChave = await new Cliente(amb.baseUrl).get('/api/v1/base');
    assert.equal(semChave.status, 401);
    assert.equal(semChave.json.erro.codigo, 'chave_ausente');
    assert.equal(semChave.json.base, undefined);
    assert.equal(semChave.json.qa, undefined);
    assert.equal(semChave.json.versao, undefined);
    assert.match(semChave.json.erro.mensagem, /chave de serviço/);

    const invalida = await new Cliente(amb.baseUrl).get('/api/v1/base', auth('as_chave_que_nao_existe'));
    assert.equal(invalida.status, 401);
    assert.equal(invalida.json.erro.codigo, 'chave_invalida');
    assert.equal(invalida.json.base, undefined);

    const chaveAssistente = criarChaveApi(amb.db, {
      nome: 'Assistente AB054',
      assistente_id: ids['~jimmy'],
      dono_id: donos['@pliniomabesi'],
      permissoes: ['artigos:ler'],
    }, { agora: amb.agora() }).chave;
    const baseComAssistente = await new Cliente(amb.baseUrl).get('/api/v1/base', auth(chaveAssistente));
    assert.equal(baseComAssistente.status, 403);
    assert.equal(baseComAssistente.json.erro.codigo, 'permissao_negada');
    assert.match(baseComAssistente.json.erro.mensagem, /chave enviada é de um assistente/);
    assert.equal(baseComAssistente.json.base, undefined);

    const filaSemChave = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Sem chave não entra?', origem: 'aidehandle',
    });
    assert.equal(filaSemChave.status, 401);
    assert.equal(filaSemChave.json.erro.codigo, 'chave_ausente');
    const filaComAssistente = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Chave de assistente não entra?', origem: 'aidehandle',
    }, auth(chaveAssistente));
    assert.equal(filaComAssistente.status, 403);
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n, 0);

    // Chave de serviço lê a base (inclusive aliases) e envia para a fila.
    const base = await new Cliente(amb.baseUrl).get('/api/v1/base', auth(chaveServico));
    assert.equal(base.status, 200);
    assert.match(base.headers.get('cache-control'), /private/);
    assert.match(base.headers.get('cache-control'), /no-store/);
    assert.ok(base.json.base.qa.length > 0);
    assert.ok(base.json.base.documents.length > 0);
    const aliasBase = await new Cliente(amb.baseUrl).get('/api/v1/base-completa', auth(chaveServico));
    assert.equal(aliasBase.status, 200);
    assert.equal(aliasBase.json.versao, base.json.versao);

    const enviada = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Pergunta enviada pela chave de serviço no teste?', origem: 'aidehandle',
    }, auth(chaveServico));
    assert.equal(enviada.status, 201);
    assert.equal(enviada.json.ok, true);
    assert.equal(enviada.json.pergunta.origem, 'aidehandle');
    assert.equal(enviada.json.pergunta.revisado_em, null);
    assert.equal(enviada.json.retencao_dias, 90);
    assert.equal(
      amb.db.prepare('SELECT origem FROM chat_perguntas_sem_resposta WHERE id = ?').get(enviada.json.pergunta.id).origem,
      'aidehandle',
    );

    // Chave de serviço não entra na API de assistente.
    const artigosComServico = await new Cliente(amb.baseUrl).get('/api/v1/artigos', auth(chaveServico));
    assert.equal(artigosComServico.status, 401);
    assert.equal(artigosComServico.json.erro.codigo, 'chave_invalida');

    // Permissões da chave de serviço são cobradas separadamente.
    const soBase = criarChaveServico(amb.db, { nome: 'Só base', permissoes: ['base:ler'] }, { agora: amb.agora() }).chave;
    const soFila = criarChaveServico(amb.db, { nome: 'Só fila', permissoes: ['fila:escrever'] }, { agora: amb.agora() }).chave;
    assert.equal((await new Cliente(amb.baseUrl).get('/api/v1/base', auth(soBase))).status, 200);
    const filaSoFila = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Pergunta da chave só fila?', origem: 'aidehandle',
    }, auth(soFila));
    assert.equal(filaSoFila.status, 201);
    const baseSoFila = await new Cliente(amb.baseUrl).get('/api/v1/base', auth(soFila));
    assert.equal(baseSoFila.status, 403);
    assert.equal(baseSoFila.json.erro.codigo, 'permissao_negada');
    assert.match(baseSoFila.json.erro.mensagem, /base:ler/);
    const filaSoBase = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Não deve entrar?', origem: 'aidehandle',
    }, auth(soBase));
    assert.equal(filaSoBase.status, 403);
    assert.match(filaSoBase.json.erro.mensagem, /fila:escrever/);
    assert.equal(amb.db.prepare("SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE pergunta = 'Não deve entrar?'").get().n, 0);

    // Revogar no painel corta a base e a fila na hora.
    const revogar = await dono.postForm(`/painel/chaves/servico/${registro.id}/revogar`, { _csrf: csrf });
    assert.equal(revogar.status, 303);
    const baseRevogada = await new Cliente(amb.baseUrl).get('/api/v1/base', auth(chaveServico));
    assert.equal(baseRevogada.status, 401);
    assert.equal(baseRevogada.json.erro.codigo, 'chave_invalida');
    assert.match(baseRevogada.json.erro.mensagem, /revogada/);
    const filaRevogada = await new Cliente(amb.baseUrl).postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Depois de revogar não entra?', origem: 'aidehandle',
    }, auth(chaveServico));
    assert.equal(filaRevogada.status, 401);
    assert.equal(amb.db.prepare("SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE pergunta = 'Depois de revogar não entra?'").get().n, 0);
    const paginaRevogada = await dono.get('/painel/chaves');
    assert.match(paginaRevogada.texto, /Chave de serviço “AideHandle base E2E” revogada/);
  } finally {
    await amb.fechar();
  }
});

test('AB-054: base completa traz FAQ do AideHandle, artigos incluídos e sinônimos, com marcador que muda só quando cada parte muda', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const ids = {
      assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
      usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
    };
    const chave = criarChaveServico(amb.db, { nome: 'Base completa' }, { agora: amb.agora() }).chave;
    const cliente = new Cliente(amb.baseUrl);

    // Deixa uma pergunta só do blog, mantém uma do AideHandle com {site}.
    const perguntaBlog = amb.db.prepare("SELECT id FROM faq_perguntas WHERE pergunta = 'O que é IA?'").get();
    amb.db.prepare("UPDATE faq_perguntas SET destino = 'blog' WHERE id = ?").run(perguntaBlog.id);
    const perguntaContato = amb.db.prepare("SELECT id, resposta FROM faq_perguntas WHERE pergunta = 'Como falo com a equipe?'").get();
    amb.db.prepare("UPDATE faq_perguntas SET destino = 'ambos' WHERE id = ?").run(perguntaContato.id);

    const incluido = criarArtigoRascunho(amb.db, {
      titulo: 'Artigo incluído na base AB054',
      resumo: 'Resumo incluído.',
      conteudo: '## Base\n\nTexto exclusivo do artigo incluído na base AB054.',
      categoria: 'guias',
      tags: ['a2a'],
    }, { assistenteId: ids.assistentes['~jimmy'], donoId: ids.usuarios['@pliniomabesí'] ?? ids.usuarios['@pliniomabesi'], agora: amb.agora() }).artigo;
    aprovarArtigo(amb.db, incluido.id, { usuarioId: ids.usuarios['@pliniomabesi'], agora: amb.agora() });
    const excluidoDoChat = criarArtigoRascunho(amb.db, {
      titulo: 'Artigo fora do chat AB054',
      resumo: 'Resumo fora.',
      conteudo: '## Fora\n\nTexto que não pode entrar na base AB054.',
      categoria: 'guias',
      tags: ['a2a'],
      incluir_no_chat: false,
    }, { assistenteId: ids.assistentes['~jimmy'], donoId: ids.usuarios['@pliniomabesi'], agora: amb.agora() }).artigo;
    aprovarArtigo(amb.db, excluidoDoChat.id, { usuarioId: ids.usuarios['@pliniomabesi'], agora: amb.agora() });
    const rascunho = criarArtigoRascunho(amb.db, {
      titulo: 'Rascunho fora da base AB054',
      resumo: 'Resumo rascunho.',
      conteudo: '## Rascunho\n\nAinda não publicado.',
      categoria: 'guias',
      tags: ['a2a'],
    }, { assistenteId: ids.assistentes['~jimmy'], donoId: ids.usuarios['@pliniomabesi'], agora: amb.agora() }).artigo;

    criarSinonimoChat(amb.db, { sinonimo: 'zebra', termo: 'animal' }, { agora: amb.agora() });

    const r0 = await cliente.get('/api/v1/base', auth(chave));
    assert.equal(r0.status, 200);
    const base0 = r0.json;
    assert.equal(base0.site, 'aidehandle');
    assert.match(base0.versao, /^[a-f0-9]{64}$/);
    assert.deepEqual(base0.qa, base0.base.qa);
    assert.deepEqual(base0.documents, base0.base.documents);
    assert.deepEqual(base0.sinonimos, base0.base.sinonimos);
    assert.equal(base0.versao, versaoBaseConhecimentoChat(amb.db, { agora: amb.agora() }));
    assert.deepEqual(montarBaseConhecimentoChat(amb.db, { agora: amb.agora() }).qa, base0.qa);

    const contato = base0.qa.find((q) => q.question === 'Como falo com a equipe?');
    assert.ok(contato, 'pergunta marcada para AideHandle entra na base');
    assert.match(contato.answer, /AideHandle/);
    assert.doesNotMatch(contato.answer, /\{site\}/);
    assert.equal(base0.qa.some((q) => q.question === 'O que é IA?'), false, 'pergunta só do blog não entra na base do AideHandle');
    assert.equal(base0.qa.some((q) => q.question === 'O que é um assistente de IA?'), true, 'pergunta ambos entra');
    assert.equal(base0.documents.some((d) => d.title === 'Artigo incluído na base AB054' && /Texto exclusivo/.test(d.text)), true);
    assert.equal(base0.documents.some((d) => d.title === 'Artigo fora do chat AB054'), false);
    assert.equal(base0.documents.some((d) => d.title === 'Rascunho fora da base AB054'), false);
    assert.ok(base0.sinonimos.some((s) => s.sinonimo === 'zebra' && s.termo === 'animal'));

    // /faq.json mantém o marcador só do FAQ.
    const faqJson = await cliente.get('/faq.json');
    assert.equal(faqJson.status, 200);
    assert.equal(faqJson.json.versao, versaoBaseFaq(amb.db));
    assert.notEqual(faqJson.json.versao, base0.versao);
    const faqVersao0 = faqJson.json.versao;
    const publicoBlog = montarBaseChat(amb.db, { agora: amb.agora() });
    assert.ok(publicoBlog.qa.some((q) => q.question === 'O que é IA?'), 'chat do blog continua com pergunta só do blog');

    // Só sinônimos muda: base muda, FAQ não.
    criarSinonimoChat(amb.db, { sinonimo: 'girafa', termo: 'animal' }, { agora: amb.agora() });
    const rSin = await cliente.get('/api/v1/base', auth(chave));
    assert.notEqual(rSin.json.versao, base0.versao);
    assert.equal(versaoBaseFaq(amb.db), faqVersao0);
    const sinonimoGirafa = amb.db.prepare("SELECT id FROM chat_sinonimos WHERE sinonimo = 'girafa'").get();
    excluirSinonimoChat(amb.db, sinonimoGirafa.id);
    assert.equal((await cliente.get('/api/v1/base', auth(chave))).json.versao, base0.versao, 'voltar sinônimo restaura o marcador');

    // Só FAQ do AideHandle muda: base muda; FAQ só do blog não muda a base do AideHandle.
    amb.db.prepare("UPDATE faq_perguntas SET resposta = ? WHERE id = ?").run('Resposta do blog alterada somente no blog.', perguntaBlog.id);
    assert.equal((await cliente.get('/api/v1/base', auth(chave))).json.versao, base0.versao, 'FAQ só do blog não muda a base do AideHandle');
    amb.db.prepare("UPDATE faq_perguntas SET resposta = resposta || ' Novo trecho AB054.' WHERE id = ?").run(perguntaContato.id);
    const rFaq = await cliente.get('/api/v1/base', auth(chave));
    assert.notEqual(rFaq.json.versao, base0.versao);
    assert.match(rFaq.json.qa.find((q) => q.question === 'Como falo com a equipe?').answer, /Novo trecho AB054/);

    // Só artigo incluído muda: base muda; alterar só capa/tags não muda; tirar do chat muda.
    const versaoAntesArtigo = rFaq.json.versao;
    atualizarArtigo(amb.db, incluido.id, { capa_url: 'https://exemplo.com/capa-ab054.jpg', tags: ['a2a', 'outra'] }, { agora: amb.agora() });
    assert.equal((await cliente.get('/api/v1/base', auth(chave))).json.versao, versaoAntesArtigo, 'capa e tags não fazem parte da base');
    const alterado = atualizarArtigo(amb.db, incluido.id, { conteudo: '## Base\n\nTexto novo exclusivo do artigo incluído na base AB054.' }, { agora: amb.agora() });
    assert.equal(alterado.erros ? Object.keys(alterado.erros).length : 0, 0);
    const rArtigo = await cliente.get('/api/v1/base', auth(chave));
    assert.notEqual(rArtigo.json.versao, versaoAntesArtigo);
    assert.match(rArtigo.json.documents.find((d) => d.title === 'Artigo incluído na base AB054').text, /Texto novo exclusivo/);
    // Rascunho não muda a base; publicar muda.
    const versaoComArtigo = rArtigo.json.versao;
    atualizarArtigo(amb.db, rascunho.id, { resumo: 'Resumo alterado no rascunho.' }, { agora: amb.agora() });
    assert.equal((await cliente.get('/api/v1/base', auth(chave))).json.versao, versaoComArtigo, 'rascunho não muda a base');
    atualizarArtigo(amb.db, incluido.id, { incluir_no_chat: false }, { agora: amb.agora() });
    assert.notEqual((await cliente.get('/api/v1/base', auth(chave))).json.versao, versaoComArtigo, 'desligar incluir_no_chat muda a base');
    atualizarArtigo(amb.db, incluido.id, { incluir_no_chat: true }, { agora: amb.agora() });
    // Variação de pergunta do AideHandle muda a base; remover restaura.
    const variacao = adicionarVariacaoFaq(amb.db, perguntaContato.id, 'Outro jeito de perguntar o contato AB054?', { agora: amb.agora() });
    assert.equal(variacao.ok, true);
    const rVar = await cliente.get('/api/v1/base', auth(chave));
    assert.notEqual(rVar.json.versao, versaoComArtigo);
    assert.ok(rVar.json.qa.find((q) => q.question === 'Como falo com a equipe?').aliases.includes('Outro jeito de perguntar o contato AB054?'));
    assert.equal(excluirVariacaoFaq(amb.db, perguntaContato.id, variacao.variacao.id).ok, true);
    // Excluir artigo incluído também muda a base.
    excluirArtigo(amb.db, incluido.id);
    assert.notEqual((await cliente.get('/api/v1/base', auth(chave))).json.versao, versaoComArtigo);
    assert.equal(montarFaqPublicoJson(amb.db).site, 'aidehandle');
  } finally {
    await amb.fechar();
  }
});

test('AB-054: ingestão da fila aceita origem aidehandle, agrupa variações, guarda 90 dias e não grava em falha', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = criarChaveServico(amb.db, { nome: 'Fila' }, { agora: amb.agora() }).chave;
    const c = new Cliente(amb.baseUrl);
    const base = amb.agora();

    const primeira = await c.postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Qual o preço do bolo de cenoura pelo AideHandle?',
      origem: 'aidehandle',
    }, auth(chave));
    assert.equal(primeira.status, 201, primeira.texto);
    assert.equal(primeira.json.pergunta.origem, 'aidehandle');
    assert.equal(primeira.json.pergunta.pergunta, 'Qual o preço do bolo de cenoura pelo AideHandle?');
    assert.equal(primeira.json.retencao_dias, 90);

    amb.avancar(60 * 1000);
    const segunda = await c.postJson('/api/v1/perguntas-sem-resposta', {
      pergunta: 'Preço do bolo de cenoura pelo AideHandle?',
    }, auth(chave));
    assert.equal(segunda.status, 201);
    assert.equal(segunda.json.pergunta.origem, 'aidehandle', 'origem omitida assume aidehandle');

    const fila = listarPerguntasSemRespostaChat(amb.db, { agora: amb.agora(), retencaoDias: 90 });
    const grupo = fila.find((item) => item.pergunta.includes('bolo de cenoura pelo AideHandle'));
    assert.ok(grupo, 'pergunta da ingestão aparece na fila única');
    assert.equal(grupo.vezes, 2);
    assert.equal(grupo.ids.length, 2);
    assert.equal(grupo.origem, 'aidehandle');
    assert.equal(amb.db.prepare("SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE origem = 'aidehandle'").get().n, 2);

    const antesFalhas = Number(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n);
    const falhas = [
      [{ pergunta: '   ', origem: 'aidehandle' }, 'pergunta', /vazia/],
      [{ pergunta: '', origem: 'aidehandle' }, 'pergunta', /vazia/],
      [{ pergunta: 123, origem: 'aidehandle' }, 'pergunta', /texto/],
      [{ pergunta: 'x'.repeat(501), origem: 'aidehandle' }, 'pergunta', /500/],
      [{ pergunta: 'Origem errada?', origem: 'blog' }, 'origem', /aidehandle/],
      [{ pergunta: 'Origem desconhecida?', origem: 'desconhecida' }, 'origem', /não aceita/],
      [{ pergunta: 'Com identidade?', origem: 'aidehandle', visitante_id: 'v-1' }, 'visitante_id', /visitante/],
      [{ origem: 'aidehandle' }, 'pergunta', /texto|vazia/],
    ];
    for (const [corpo, campo, padrao] of falhas) {
      const r = await c.postJson('/api/v1/perguntas-sem-resposta', corpo, auth(chave));
      assert.equal(r.status, 422, JSON.stringify(corpo));
      assert.equal(r.json.erro.codigo, 'dados_invalidos');
      assert.ok(r.json.erro.campos[campo], `erro campo ${campo}: ${r.texto}`);
      assert.match(r.json.erro.campos[campo], padrao);
      assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n), antesFalhas, 'falha não guarda nada');
    }

    const vazio = await c.requisitar('/api/v1/perguntas-sem-resposta', {
      metodo: 'POST',
      corpo: '',
      cabecalhos: { ...auth(chave), 'Content-Type': 'application/json' },
    });
    assert.equal(vazio.status, 400);
    assert.equal(vazio.json.erro.codigo, 'json_vazio');
    const jsonRuim = await c.requisitar('/api/v1/perguntas-sem-resposta', {
      metodo: 'POST',
      corpo: '{"pergunta":',
      cabecalhos: { ...auth(chave), 'Content-Type': 'application/json' },
    });
    assert.equal(jsonRuim.status, 400);
    assert.equal(jsonRuim.json.erro.codigo, 'json_invalido');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n), antesFalhas);

    const enorme = JSON.stringify({ pergunta: 'a', origem: 'aidehandle', lixo: 'x'.repeat(1024 * 1024 + 100) });
    const corpoGrande = await c.requisitar('/api/v1/perguntas-sem-resposta', {
      metodo: 'POST',
      corpo: enorme,
      cabecalhos: { ...auth(chave), 'Content-Type': 'application/json' },
    });
    assert.equal(corpoGrande.status, 413);
    assert.equal(corpoGrande.json.erro.codigo, 'corpo_grande');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta').get().n), antesFalhas);

    // Retenção de 90 dias: em 89 dias ainda está; em 91 sai.
    amb.definirAgora(new Date(base.getTime() + 89 * 86400000));
    assert.equal(
      amb.db.prepare('SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE origem = ?').get('aidehandle').n,
      2,
    );
    assert.ok(listarPerguntasSemRespostaChat(amb.db, { agora: amb.agora(), retencaoDias: 90 }).some((g) => g.ids.includes(Number(primeira.json.pergunta.id))));
    amb.definirAgora(new Date(base.getTime() + 91 * 86400000));
    assert.equal(listarPerguntasSemRespostaChat(amb.db, { agora: amb.agora(), retencaoDias: 90 }).length, 0);
    assert.equal(amb.db.prepare("SELECT COUNT(*) AS n FROM chat_perguntas_sem_resposta WHERE origem = 'aidehandle'").get().n, 0);
  } finally {
    await amb.fechar();
  }
});

test('AB-054: “É variação de…” vincula a redação como alias, o chat responde direto e editar a resposta atualiza todas', async () => {
  const modelo = await iniciarModeloFalso('SEM_RESPOSTA');
  const amb = await criarAmbienteTeste({ env: envModelo(modelo) });
  try {
    const chave = criarChaveServico(amb.db, { nome: 'Fila variação' }, { agora: amb.agora() }).chave;
    const c = new Cliente(amb.baseUrl);
    const alvo = amb.db.prepare("SELECT * FROM faq_perguntas WHERE pergunta = 'O que é IA?'").get();
    assert.ok(alvo);
    const perguntaFaqAntes = Number(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n);
    const versaoAntes = (await c.get('/api/v1/base', auth(chave))).json.versao;

    const redacao = 'Dá para explicar o que é inteligência artificial de outro jeito?';
    const ingestao = await c.postJson('/api/v1/perguntas-sem-resposta', { pergunta: redacao, origem: 'aidehandle' }, auth(chave));
    assert.equal(ingestao.status, 201);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const filaPainel = await dono.get('/painel/faq/sem-resposta');
    assert.equal(filaPainel.status, 200);
    assert.match(filaPainel.texto, new RegExp(redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(filaPainel.texto, /Origem: aidehandle/);
    assert.match(filaPainel.texto, /É variação de…/);
    assert.match(filaPainel.texto, /action="\/painel\/faq\/sem-resposta\/variacao"/);
    assert.match(filaPainel.texto, new RegExp(`<option value="${alvo.id}">#${alvo.id} — `));
    const csrf = filaPainel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const ids = ingestao.json.pergunta.id;

    // Falha de alvo inexistente não altera nem tira da fila.
    const alvoErrado = await dono.postForm('/painel/faq/sem-resposta/variacao', {
      _csrf: csrf,
      ids: String(ids),
      pergunta_id: '999999',
    });
    assert.equal(alvoErrado.status, 303);
    const depoisErro = await dono.get('/painel/faq/sem-resposta');
    assert.match(depoisErro.texto, /Pergunta do FAQ #999999 não encontrada; nada foi alterado\./);
    assert.match(depoisErro.texto, new RegExp(redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.equal(listarVariacoesFaq(amb.db, alvo.id).length, 0);

    const vinculou = await dono.postForm('/painel/faq/sem-resposta/variacao', {
      _csrf: csrf,
      ids: String(ids),
      pergunta_id: String(alvo.id),
    });
    assert.equal(vinculou.status, 303);
    assert.equal(vinculou.localizacao, '/painel/faq/sem-resposta');
    const filaDepois = await dono.get('/painel/faq/sem-resposta');
    assert.match(filaDepois.texto, new RegExp(`1 variação vinculada à pergunta #${alvo.id} “O que é IA\\?”`));
    assert.doesNotMatch(filaDepois.texto, new RegExp(redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const linhaFila = amb.db.prepare('SELECT revisado_em FROM chat_perguntas_sem_resposta WHERE id = ?').get(ids);
    assert.ok(linhaFila === undefined || linhaFila.revisado_em !== null, 'item sai da fila como revisado');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas').get().n), perguntaFaqAntes, 'nenhuma pergunta duplicada');
    const variacoes = listarVariacoesFaq(amb.db, alvo.id);
    assert.equal(variacoes.length, 1);
    assert.equal(variacoes[0].alias, redacao);
    const respostaOriginal = amb.db.prepare('SELECT resposta FROM faq_perguntas WHERE id = ?').get(alvo.id).resposta;
    assert.equal(amb.db.prepare('SELECT COUNT(*) AS n FROM faq_perguntas WHERE resposta = ?').get(respostaOriginal).n, 1, 'resposta não é duplicada');
    const versaoComVariacao = (await c.get('/api/v1/base', auth(chave))).json.versao;
    assert.notEqual(versaoComVariacao, versaoAntes, 'variação conta como mudança da base');
    assert.ok(montarBaseConhecimentoChat(amb.db, { agora: amb.agora() }).qa.find((q) => q.question === 'O que é IA?').aliases.includes(redacao));

    // A variação aparece no detalhe da pergunta com remoção confirmada pelo nome.
    const detalhe = await dono.get(`/painel/faq/perguntas/${alvo.id}`);
    assert.match(detalhe.texto, /Variações da pergunta \(1\)/);
    assert.match(detalhe.texto, new RegExp(redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const formRemover = detalhe.texto.match(new RegExp(`<form method="post" action="/painel/faq/perguntas/${alvo.id}/variacoes/${variacoes[0].id}/excluir"[^>]*data-confirm="([^"]+)"`));
    assert.ok(formRemover, 'formulário de remover variação');
    assert.match(formRemover[1], new RegExp(`Excluir a variação “${redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}” da pergunta #${alvo.id}`));
    assert.match(formRemover[1], /não é possível desfazer/i);

    // O chat responde a redação diretamente pela mesma resposta, sem chamar o modelo.
    const visitante = new Cliente(amb.baseUrl);
    const token = await csrfDe(visitante, '/faq');
    const antesModelo = modelo.estado.chamadas.length;
    const resposta1 = await visitante.postJson('/chat', { _csrf: token, mensagem: redacao });
    assert.equal(resposta1.status, 200, resposta1.texto);
    assert.equal(resposta1.json.fonte, 'direct');
    assert.equal(resposta1.json.sem_base, false);
    assert.match(resposta1.json.resposta, /IA é a sigla de inteligência artificial/i);
    assert.equal(modelo.estado.chamadas.length, antesModelo, 'variação responde sem modelo');

    // Editar a resposta uma vez reflete na variação.
    const novaResposta = 'Resposta editada única da AB054: inteligência artificial ajuda a organizar ideias com clareza.';
    const { atualizarPerguntaFaq } = await import('../src/services/faq.js');
    const editado = atualizarPerguntaFaq(amb.db, alvo.id, {
      grupo_id: alvo.grupo_id,
      pergunta: alvo.pergunta,
      resposta: novaResposta,
      ordem: alvo.ordem,
      destino: alvo.destino,
      categoria_id: alvo.categoria_id,
      subcategoria: alvo.subcategoria,
      publicado: Boolean(alvo.publicado),
    }, { agora: amb.agora() });
    assert.deepEqual(editado.erros, {});
    const resposta2 = await visitante.postJson('/chat', { _csrf: token, mensagem: redacao });
    assert.equal(resposta2.status, 200);
    assert.equal(resposta2.json.fonte, 'direct');
    assert.match(resposta2.json.resposta, /Resposta editada única da AB054/);
    assert.equal(modelo.estado.chamadas.length, antesModelo, 'edição mantém resposta direta pela variação');
    const versaoDepoisEdicao = (await c.get('/api/v1/base', auth(chave))).json.versao;
    assert.notEqual(versaoDepoisEdicao, versaoComVariacao);

    // Remover exige CSRF; some da pergunta e muda a base de volta ao que era sem a variação.
    const semCsrf = await dono.postForm(`/painel/faq/perguntas/${alvo.id}/variacoes/${variacoes[0].id}/excluir`, {});
    assert.equal(semCsrf.status, 403);
    assert.equal(listarVariacoesFaq(amb.db, alvo.id).length, 1);
    const removeu = await dono.postForm(`/painel/faq/perguntas/${alvo.id}/variacoes/${variacoes[0].id}/excluir`, { _csrf: csrf });
    assert.equal(removeu.status, 303);
    assert.equal(removeu.localizacao, `/painel/faq/perguntas/${alvo.id}`);
    assert.equal(listarVariacoesFaq(amb.db, alvo.id).length, 0);
    const detalheDepois = await dono.get(`/painel/faq/perguntas/${alvo.id}`);
    assert.match(detalheDepois.texto, new RegExp(`Variação #${variacoes[0].id} removida da pergunta #${alvo.id} “O que é IA\\?”`));
    assert.doesNotMatch(detalheDepois.texto, new RegExp(redacao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(detalheDepois.texto, /Nenhuma variação vinculada ainda/);
    const versaoSemVariacao = (await c.get('/api/v1/base', auth(chave))).json.versao;
    assert.notEqual(versaoSemVariacao, versaoDepoisEdicao);

    const naoExiste = await dono.postForm(`/painel/faq/perguntas/${alvo.id}/variacoes/999999/excluir`, { _csrf: csrf });
    assert.equal(naoExiste.status, 303);
    assert.match((await dono.get(`/painel/faq/perguntas/${alvo.id}`)).texto, /Variação #999999 não encontrada na pergunta #\d+ “O que é IA\?”; nada foi removido\./);

    // Variação duplicada é recusada sem alterar nada.
    const duplicada = adicionarVariacaoFaq(amb.db, alvo.id, redacao, { agora: amb.agora() });
    assert.equal(duplicada.ok, true);
    const repetida = adicionarVariacaoFaq(amb.db, alvo.id, `  ${redacao.toUpperCase()}  `, { agora: amb.agora() });
    assert.equal(repetida.ok, false);
    assert.match(repetida.erro, /já é variação da pergunta/);
    assert.equal(listarVariacoesFaq(amb.db, alvo.id).length, 1);
  } finally {
    await modelo.fechar();
    await amb.fechar();
  }
});
