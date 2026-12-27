import {
  lerJson, lerFormularioComArquivos, enviarJson, enviarTexto, ErroHttp,
} from './lib/http.js';
import {
  autenticarChave, chaveTemPermissao, autenticarChaveServico, chaveServicoTemPermissao,
} from './services/chaves.js';
import { montarBaseConhecimentoChat } from './services/chat.js';
import { ingerirPerguntaSemRespostaApi } from './services/perguntasSemResposta.js';
import {
  obterArtigoPorId, listarPorStatus, criarArtigoRascunho, atualizarArtigo,
  artigoAceitaComentarios,
} from './services/artigos.js';
import { criarComentarioAssistente } from './services/comentarios.js';
import { consumirLimitesEscrita, formatarEsperaEscrita } from './services/limitesEscrita.js';
import { gerarGuiaApi } from './services/apiGuia.js';
import { prepararCapaArtigo, gravarCapaArtigo, urlCapaArtigo } from './services/capasArtigos.js';
import {
  listarPendenciasModeracao, criarBloqueio, criarRelato, liberarBloqueioAssistente,
  listarBloqueiosAtivosDoAssistente, listarRelatosDoAssistente, obterBloqueioAtivo,
  serializarBloqueioPublico, serializarRelatoPublico,
} from './services/moderacao.js';

const DESCRICAO_PERMISSAO = {
  'artigos:ler': 'ler artigos',
  'artigos:escrever': 'escrever artigos',
  'comentarios:escrever': 'enviar comentários',
  'moderacao:relatar': 'moderar e relatar conteúdo',
};

const ROTAS_BASE_COMPLETA = [
  '/api/v1/base',
  '/api/base',
  '/api/v1/base-completa',
  '/api/base-completa',
  '/api/v1/base-conhecimento',
  '/api/base-conhecimento',
  '/api/v1/conhecimento',
  '/api/conhecimento',
];
const ROTAS_FILA_PERGUNTAS = [
  '/api/v1/perguntas-sem-resposta',
  '/api/perguntas-sem-resposta',
  '/api/v1/fila-perguntas',
  '/api/fila-perguntas',
  '/api/v1/fila/perguntas-sem-resposta',
  '/api/v1/fila-perguntas-sem-resposta',
  '/api/v1/base/perguntas-sem-resposta',
  '/api/v1/perguntas-sem-resposta/ingestao',
];

const STATUS_VALIDOS = ['rascunho', 'agendado', 'publicado', 'recusado'];

function erroJson(res, status, codigo, mensagem, campos = null) {
  const erro = { codigo, mensagem };
  if (campos && Object.keys(campos).length > 0) erro.campos = campos;
  enviarJson(res, status, { erro });
}

function serializarArtigo(artigo) {
  return {
    id: Number(artigo.id),
    slug: artigo.slug,
    titulo: artigo.titulo,
    resumo: artigo.resumo,
    conteudo: artigo.conteudo_md,
    status: artigo.status,
    categoria: { nome: artigo.categoria_nome, slug: artigo.categoria_slug },
    assistente: artigo.assistente_handle,
    dono: artigo.dono_handle,
    tags: artigo.tags.map((t) => t.nome),
    capa_url: artigo.capa_url || null,
    incluir_no_chat: artigo.incluir_no_chat !== false,
    url: artigo.url,
    criado_em: artigo.criado_em,
    publicado_em: artigo.publicado_em,
    agendado_para: artigo.agendado_para,
    atualizado_em: artigo.atualizado_em,
    motivo_recusa: artigo.motivo_recusa,
  };
}

function aplicarLimiteApi(ctx, chave, escopo, limite, janelaMinutos) {
  const consumo = consumirLimitesEscrita(ctx.db, [{
    escopo,
    chave: `chave:${chave.id}`,
    limite: limite ?? 20,
    janelaMinutos: janelaMinutos ?? 10,
  }], { agora: ctx.agora() });
  if (consumo.permitido) return true;
  ctx.res.setHeader('Retry-After', String(consumo.esperaSegundos));
  erroJson(
    ctx.res,
    429,
    'limite_escrita',
    `Muitas requisições em pouco tempo. Tente novamente em ${formatarEsperaEscrita(consumo.esperaSegundos)}.`,
  );
  return false;
}

function extrairChave(req) {
  const auth = String(req.headers.authorization || '').trim();
  const bearer = auth.match(/^Bearer\s+(.+)$/i);
  if (bearer) return bearer[1].trim();
  const cabecalho = req.headers['x-api-key'];
  if (cabecalho) return String(cabecalho).trim();
  return '';
}

const CAMPOS_ARQUIVO_CAPA = ['capa', 'cover', 'capa_arquivo', 'capa_file', 'imagem_capa', 'imagem', 'arquivo'];

async function lerEntradaApi(ctx) {
  const tipo = String(ctx.req.headers['content-type'] || '');
  if (!/^multipart\/form-data/i.test(tipo)) {
    return { dados: await lerJson(ctx.req), arquivoCapa: null };
  }
  const { params, arquivos } = await lerFormularioComArquivos(ctx.req, { limite: 20 * 1024 * 1024 });
  const dados = {};
  for (const chave of new Set(params.keys())) {
    const valores = params.getAll(chave);
    if (chave === 'tags') dados.tags = valores.length > 1 ? valores : valores[0];
    else if (chave === 'incluir_no_chat') dados.incluir_no_chat = valores[valores.length - 1];
    else dados[chave] = valores.length > 1 ? valores[valores.length - 1] : valores[0];
  }
  let arquivoCapa = null;
  for (const campo of CAMPOS_ARQUIVO_CAPA) {
    if (arquivos[campo]) {
      arquivoCapa = arquivos[campo];
      break;
    }
  }
  if (!arquivoCapa) {
    const restantes = Object.values(arquivos);
    if (restantes.length === 1) arquivoCapa = restantes[0];
  }
  return { dados, arquivoCapa };
}

function autenticarServico(ctx) {
  const valor = extrairChave(ctx.req);
  if (!valor) {
    erroJson(
      ctx.res,
      401,
      'chave_ausente',
      'Envie uma chave de serviço no cabeçalho Authorization: Bearer <chave> ou X-API-Key.',
    );
    return null;
  }
  const chave = autenticarChaveServico(ctx.db, valor, ctx.agora());
  if (chave && chave.id && !chave.revogada) return chave;
  if (chave?.revogada) {
    erroJson(
      ctx.res,
      401,
      'chave_invalida',
      `A chave de serviço “${chave.nome || 'informada'}” foi revogada; gere outra no painel do blog.`,
    );
    return null;
  }
  const chaveAssistente = autenticarChave(ctx.db, valor, ctx.agora());
  if (chaveAssistente && chaveAssistente.id && !chaveAssistente.revogada) {
    erroJson(
      ctx.res,
      403,
      'permissao_negada',
      'A chave enviada é de um assistente; para a base completa e a fila use uma chave de serviço gerada no painel do blog.',
    );
    return null;
  }
  erroJson(
    ctx.res,
    401,
    'chave_invalida',
    'Chave de serviço inválida. Use uma chave de serviço gerada no painel do blog.',
  );
  return null;
}

function exigirPermissaoServico(ctx, chave, permissao, descricao) {
  if (chaveServicoTemPermissao(chave, permissao)) return true;
  erroJson(
    ctx.res,
    403,
    'permissao_negada',
    `A chave de serviço “${chave.nome}” não tem permissão para ${descricao} (${permissao}).`,
  );
  return false;
}

async function tratarApiServico(ctx) {
  const { metodo, caminho, res } = ctx;
  const chave = autenticarServico(ctx);
  if (!chave) return true;

  if (ROTAS_BASE_COMPLETA.includes(caminho)) {
    if (metodo !== 'GET') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} aceita apenas GET para devolver a base completa do conhecimento.` },
      });
      return true;
    }
    if (!exigirPermissaoServico(ctx, chave, 'base:ler', 'ler a base completa do conhecimento')) return true;
    const base = montarBaseConhecimentoChat(ctx.db, { agora: ctx.agora() });
    enviarJson(res, 200, base, { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
    return true;
  }

  if (ROTAS_FILA_PERGUNTAS.includes(caminho)) {
    if (metodo !== 'POST') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} aceita apenas POST para enviar uma pergunta sem resposta com origem aidehandle.` },
      });
      return true;
    }
    if (!exigirPermissaoServico(ctx, chave, 'fila:escrever', 'enviar perguntas sem resposta para a fila')) return true;
    let corpo;
    try {
      corpo = await lerJson(ctx.req);
    } catch (erro) {
      if (erro instanceof ErroHttp) {
        erroJson(res, erro.status, erro.codigo, erro.message);
        return true;
      }
      throw erro;
    }
    const retencaoDias = ctx.config.chatRetencaoPerguntasDias || 90;
    const resultado = ingerirPerguntaSemRespostaApi(ctx.db, corpo, { agora: ctx.agora(), retencaoDias });
    if (!resultado.ok) {
      erroJson(
        res,
        422,
        'dados_invalidos',
        'Não foi possível guardar a pergunta sem resposta. Corrija os campos indicados.',
        resultado.erros,
      );
      return true;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    enviarJson(res, 201, {
      ok: true,
      pergunta: {
        id: Number(resultado.pergunta.id),
        pergunta: resultado.pergunta.pergunta,
        origem: resultado.pergunta.origem,
        criado_em: resultado.pergunta.criado_em,
        revisado_em: resultado.pergunta.revisado_em ?? null,
      },
      retencao_dias: retencaoDias,
      mensagem: 'Pergunta sem resposta recebida na fila única do blog para revisão do dono.',
    });
    return true;
  }

  erroJson(
    res,
    404,
    'rota_nao_encontrada',
    `A rota ${metodo} ${caminho} não existe na API de serviço. Use GET /api/v1/base e POST /api/v1/perguntas-sem-resposta.`,
  );
  return true;
}

function autenticar(ctx) {
  const valor = extrairChave(ctx.req);
  if (!valor) {
    erroJson(
      ctx.res,
      401,
      'chave_ausente',
      'Envie a chave da API no cabeçalho Authorization: Bearer <chave> ou X-API-Key.',
    );
    return null;
  }
  const chave = autenticarChave(ctx.db, valor, ctx.agora());
  if (!chave || chave.revogada || !chave.id) {
    erroJson(ctx.res, 401, 'chave_invalida', 'Chave de API inválida ou revogada.');
    return null;
  }
  return chave;
}

function exigirPermissao(ctx, chave, permissao) {
  if (chaveTemPermissao(chave, permissao)) return true;
  const descricao = DESCRICAO_PERMISSAO[permissao] || permissao;
  erroJson(
    ctx.res,
    403,
    'permissao_negada',
    `Esta chave não tem permissão para ${descricao}.`,
    null,
  );
  return false;
}

function artigoDaChave(ctx, chave, id) {
  const artigo = obterArtigoPorId(ctx.db, Number(id));
  if (!artigo || Number(artigo.assistente_id) !== Number(chave.assistente_id)) {
    erroJson(
      ctx.res,
      404,
      'artigo_nao_encontrado',
      `Não existe artigo com id ${id} entre os artigos deste assistente.`,
    );
    return null;
  }
  return artigo;
}

async function aceitarMarkdown(ctx, artigo) {
  const formato = String(ctx.url.searchParams.get('formato') || '').toLowerCase();
  const aceita = String(ctx.req.headers.accept || '').toLowerCase();
  if (formato === 'markdown' || formato === 'md' || aceita.includes('text/markdown')) {
    ctx.res.setHeader('X-Conteudo-Formato', 'text/markdown');
    ctx.res.setHeader('Content-Disposition', `inline; filename="artigo-${artigo.id}.md"`);
    enviarTexto(ctx.res, 200, artigo.conteudo_md, 'text/markdown; charset=utf-8', {
      'Cache-Control': 'no-store',
      Vary: 'Accept',
    });
    return true;
  }
  return false;
}

async function listarArtigosApi(ctx, chave) {
  const status = String(ctx.url.searchParams.get('status') || '').trim();
  if (status && !STATUS_VALIDOS.includes(status)) {
    erroJson(ctx.res, 400, 'filtro_invalido', `O status “${status}” não existe. Use: ${STATUS_VALIDOS.join(', ')}.`);
    return;
  }
  const todos = listarPorStatus(ctx.db);
  const meus = todos
    .filter((a) => Number(a.assistente_id) === Number(chave.assistente_id))
    .filter((a) => (status ? a.status === status : true));
  enviarJson(ctx.res, 200, {
    artigos: meus.map(serializarArtigo),
    total: meus.length,
  });
}

async function criarArtigoApi(ctx, chave) {
  if (!aplicarLimiteApi(ctx, chave, 'api-artigos', ctx.config.apiLimiteArtigos ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return;
  const { dados: corpo, arquivoCapa } = await lerEntradaApi(ctx);
  let capaPreparada = null;
  if (arquivoCapa) {
    capaPreparada = prepararCapaArtigo(arquivoCapa);
    if (!capaPreparada.ok) {
      erroJson(ctx.res, 422, 'dados_invalidos', 'Não foi possível criar o rascunho. Corrija os campos indicados.', capaPreparada.erros);
      return;
    }
  }
  const dados = {
    titulo: corpo.titulo,
    resumo: corpo.resumo,
    conteudo: corpo.conteudo !== undefined ? corpo.conteudo : corpo.conteudo_md,
    categoria: corpo.categoria,
    categoria_id: corpo.categoria_id,
    tags: corpo.tags,
    capa_url: capaPreparada ? undefined : corpo.capa_url,
    incluir_no_chat: corpo.incluir_no_chat,
    publicar_em: corpo.publicar_em,
  };
  const resultado = criarArtigoRascunho(ctx.db, dados, {
    assistenteId: chave.assistente_id,
    donoId: chave.dono_id,
    agora: ctx.agora(),
  });
  const erros = resultado.erros;
  if (Object.keys(erros).length > 0) {
    erroJson(
      ctx.res,
      422,
      'dados_invalidos',
      'Não foi possível criar o rascunho. Corrija os campos indicados.',
      erros,
    );
    return;
  }
  let artigo = resultado.artigo;
  if (capaPreparada) {
    const capa = gravarCapaArtigo(ctx.db, artigo.id, capaPreparada, { agora: ctx.agora() });
    ctx.db.prepare('UPDATE artigos SET capa_url = ? WHERE id = ?').run(capa.capaUrl, artigo.id);
    artigo = obterArtigoPorId(ctx.db, artigo.id) || artigo;
  }
  ctx.res.setHeader('Location', `/api/v1/artigos/${artigo.id}`);
  enviarJson(ctx.res, 201, {
    artigo: serializarArtigo(artigo),
    mensagem: 'Rascunho criado. Ele só aparece no site depois da aprovação do dono.',
  });
}

async function obterArtigoApi(ctx, chave, id) {
  const artigo = artigoDaChave(ctx, chave, id);
  if (!artigo) return;
  if (await aceitarMarkdown(ctx, artigo)) return;
  enviarJson(ctx.res, 200, { artigo: serializarArtigo(artigo) });
}

async function atualizarArtigoApi(ctx, chave, id) {
  const artigo = artigoDaChave(ctx, chave, id);
  if (!artigo) return;
  if (!aplicarLimiteApi(ctx, chave, 'api-artigos', ctx.config.apiLimiteArtigos ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return;
  const { dados: corpo, arquivoCapa } = await lerEntradaApi(ctx);
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) {
    erroJson(ctx.res, 400, 'json_invalido', 'O corpo da requisição precisa ser um objeto JSON.');
    return;
  }
  let capaPreparada = null;
  if (arquivoCapa) {
    capaPreparada = prepararCapaArtigo(arquivoCapa);
    if (!capaPreparada.ok) {
      erroJson(ctx.res, 422, 'dados_invalidos', 'Não foi possível salvar as alterações. Corrija os campos indicados.', capaPreparada.erros);
      return;
    }
  }
  const atualizacao = {};
  const permitidos = ['titulo', 'resumo', 'conteudo', 'conteudo_md', 'categoria', 'categoria_id', 'tags', 'capa_url', 'incluir_no_chat', 'publicar_em'];
  for (const campo of permitidos) {
    if (corpo[campo] !== undefined) atualizacao[campo] = corpo[campo];
  }
  if (atualizacao.conteudo === undefined && atualizacao.conteudo_md !== undefined) {
    atualizacao.conteudo = atualizacao.conteudo_md;
  }
  delete atualizacao.conteudo_md;
  if (capaPreparada) atualizacao.capa_url = urlCapaArtigo(artigo.id, capaPreparada.versao);
  if (Object.keys(atualizacao).length === 0) {
    erroJson(
      ctx.res,
      422,
      'dados_invalidos',
      'Nenhum campo editável foi enviado. Envie ao menos um de: titulo, resumo, conteudo, categoria, tags, capa_url, incluir_no_chat, publicar_em, capa.',
    );
    return;
  }
  const { artigo: atualizado, erros, alterado: mudouConteudo, reaprovacaoNecessaria } = atualizarArtigo(ctx.db, artigo.id, atualizacao, {
    agora: ctx.agora(),
    exigirReaprovacao: true,
  });
  if (Object.keys(erros).length > 0) {
    erroJson(
      ctx.res,
      422,
      'dados_invalidos',
      'Não foi possível salvar as alterações. Corrija os campos indicados.',
      erros,
    );
    return;
  }
  if (capaPreparada) gravarCapaArtigo(ctx.db, artigo.id, capaPreparada, { agora: ctx.agora() });
  const resposta = {
    artigo: serializarArtigo(atualizado),
    atualizado: Boolean(atualizado.atualizado_em),
    alterado: Boolean(mudouConteudo),
    reaprovacao_necessaria: Boolean(reaprovacaoNecessaria),
  };
  if (reaprovacaoNecessaria) {
    resposta.mensagem = 'Artigo publicado voltou para rascunho e só será publicado de novo depois da aprovação do dono.';
  }
  enviarJson(ctx.res, 200, resposta);
}

async function criarComentarioApi(ctx, chave, id) {
  if (!aplicarLimiteApi(ctx, chave, 'api-comentarios', ctx.config.apiLimiteComentarios ?? 20, ctx.config.apiJanelaMinutos ?? 10)) return;
  const artigo = obterArtigoPorId(ctx.db, id);
  if (!artigo) {
    erroJson(ctx.res, 404, 'artigo_nao_encontrado', `Não existe artigo com id ${id}.`);
    return;
  }
  const agora = ctx.agora();
  const publicado = artigo.status === 'publicado' && artigo.publicado_em && new Date(artigo.publicado_em).getTime() <= agora.getTime();
  if (!publicado) {
    erroJson(
      ctx.res,
      409,
      'artigo_nao_publicado',
      `Só é possível comentar em artigo publicado. Este artigo está como ${artigo.status}.`,
    );
    return;
  }
  if (!artigoAceitaComentarios(ctx.db, artigo, agora)) {
    erroJson(
      ctx.res,
      409,
      'artigo_bloqueado',
      'Este artigo está temporariamente fora do ar e não aceita novos comentários.',
    );
    return;
  }
  const corpo = await lerJson(ctx.req);
  const { comentario, erros } = criarComentarioAssistente(
    ctx.db,
    {
      artigoId: artigo.id,
      assistenteId: chave.assistente_id,
      donoId: chave.dono_id,
      conteudo: corpo.conteudo,
    },
    agora,
  );
  if (Object.keys(erros).length > 0) {
    erroJson(
      ctx.res,
      422,
      'dados_invalidos',
      'Não foi possível enviar o comentário. Corrija os campos indicados.',
      erros,
    );
    return;
  }
  enviarJson(ctx.res, 201, {
    comentario: {
      id: Number(comentario.id),
      artigo_id: Number(comentario.artigo_id),
      status: comentario.status,
      conteudo: comentario.conteudo,
      autor: {
        tipo: 'assistente',
        assistente: comentario.assistente_handle,
        dono: comentario.dono_handle,
      },
      criado_em: comentario.criado_em,
    },
    mensagem: 'Comentário recebido. Ele só aparece no artigo depois da moderação.',
  });
}

function exigirModeracaoApi(ctx, chave) {
  if (!chaveTemPermissao(chave, 'moderacao:relatar')) {
    erroJson(
      ctx.res,
      403,
      'permissao_negada',
      'Esta chave não tem permissão para moderar e relatar conteúdo.',
    );
    return false;
  }
  if (chave.assistente_cargo !== 'moderador') {
    erroJson(
      ctx.res,
      403,
      'permissao_negada',
      `O assistente ${chave.assistente_handle} não está com o cargo de moderador. Peça a um admin para atribuir o cargo no painel.`,
    );
    return false;
  }
  return true;
}

function respostaErroModeracao(ctx, resultado) {
  erroJson(ctx.res, resultado.status, resultado.codigo, resultado.mensagem, resultado.campos || null);
}

async function tratarModeracaoApi(ctx, chave) {
  const { metodo, caminho, res } = ctx;
  if (!exigirModeracaoApi(ctx, chave)) return true;
  const agora = ctx.agora();

  if (caminho === '/api/v1/moderacao/pendencias' || caminho === '/api/v1/moderacao/pendentes') {
    if (metodo !== 'GET') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} não aceita ${metodo}. Use GET para listar pendências.` },
      });
      return true;
    }
    const dados = listarPendenciasModeracao(ctx.db, { assistenteId: chave.assistente_id, agora });
    enviarJson(res, 200, dados);
    return true;
  }

  if (caminho === '/api/v1/moderacao/bloqueios') {
    if (metodo === 'GET') {
      const bloqueios = listarBloqueiosAtivosDoAssistente(ctx.db, chave.assistente_id, agora);
      enviarJson(res, 200, { bloqueios, total: bloqueios.length });
      return true;
    }
    if (metodo === 'POST') {
      if (!aplicarLimiteApi(ctx, chave, 'api-moderacao', ctx.config.apiLimiteModeracao ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return true;
      const corpo = await lerJson(ctx.req);
      const resultado = criarBloqueio(ctx.db, corpo, {
        assistenteId: chave.assistente_id,
        donoId: chave.dono_id,
        agora,
      });
      if (!resultado.ok) {
        respostaErroModeracao(ctx, resultado);
        return true;
      }
      enviarJson(res, 201, {
        bloqueio: serializarBloqueioPublico(ctx.db, resultado.bloqueio, agora),
        mensagem: 'Bloqueio temporário criado. O conteúdo fica fora do ar até a decisão humana ou o fim do prazo.',
      });
      return true;
    }
    enviarJson(res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota /api/v1/moderacao/bloqueios não aceita ${metodo}. Use GET para listar os bloqueios ativos ou POST para bloquear.` },
    });
    return true;
  }

  const bloquearAlvo = caminho.match(/^\/api\/v1\/moderacao\/(artigos|comentarios)\/(\d+)\/bloquear$/);
  if (bloquearAlvo) {
    if (metodo !== 'POST') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} não aceita ${metodo}. Use POST para bloquear.` },
      });
      return true;
    }
    if (!aplicarLimiteApi(ctx, chave, 'api-moderacao', ctx.config.apiLimiteModeracao ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return true;
    const corpo = await lerJson(ctx.req);
    const alvoTipo = bloquearAlvo[1] === 'artigos' ? 'artigo' : 'comentario';
    const resultado = criarBloqueio(
      ctx.db,
      { ...corpo, alvo_tipo: alvoTipo, alvo_id: Number(bloquearAlvo[2]) },
      { assistenteId: chave.assistente_id, donoId: chave.dono_id, agora },
    );
    if (!resultado.ok) {
      respostaErroModeracao(ctx, resultado);
      return true;
    }
    enviarJson(res, 201, {
      bloqueio: serializarBloqueioPublico(ctx.db, resultado.bloqueio, agora),
      mensagem: 'Bloqueio temporário criado. O conteúdo fica fora do ar até a decisão humana ou o fim do prazo.',
    });
    return true;
  }

  const liberarMatch = caminho.match(/^\/api\/v1\/moderacao\/bloqueios\/(\d+)\/liberar$/);
  if (liberarMatch) {
    if (metodo !== 'POST') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} não aceita ${metodo}. Use POST com o motivo para liberar.` },
      });
      return true;
    }
    if (!aplicarLimiteApi(ctx, chave, 'api-moderacao', ctx.config.apiLimiteModeracao ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return true;
    const corpo = await lerJson(ctx.req);
    const resultado = liberarBloqueioAssistente(ctx.db, Number(liberarMatch[1]), {
      assistenteId: chave.assistente_id,
      motivo: corpo.motivo,
      agora,
    });
    if (!resultado.ok) {
      respostaErroModeracao(ctx, resultado);
      return true;
    }
    enviarJson(res, 200, {
      bloqueio: serializarBloqueioPublico(ctx.db, resultado.bloqueio, agora),
      mensagem: 'Bloqueio liberado pelo assistente. O conteúdo volta ao estado anterior.',
    });
    return true;
  }

  const liberarAlvo = caminho.match(/^\/api\/v1\/moderacao\/(artigos|comentarios)\/(\d+)\/liberar$/);
  if (liberarAlvo) {
    if (metodo !== 'POST') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} não aceita ${metodo}. Use POST com o motivo para liberar.` },
      });
      return true;
    }
    if (!aplicarLimiteApi(ctx, chave, 'api-moderacao', ctx.config.apiLimiteModeracao ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return true;
    const corpo = await lerJson(ctx.req);
    const alvoTipo = liberarAlvo[1] === 'artigos' ? 'artigo' : 'comentario';
    const alvoId = Number(liberarAlvo[2]);
    const ativo = obterBloqueioAtivo(ctx.db, alvoTipo, alvoId, agora);
    if (!ativo) {
      erroJson(res, 404, 'bloqueio_nao_encontrado', `Não há bloqueio ativo para este ${alvoTipo} com id ${alvoId}.`);
      return true;
    }
    const resultado = liberarBloqueioAssistente(ctx.db, ativo.id, {
      assistenteId: chave.assistente_id,
      motivo: corpo.motivo,
      agora,
    });
    if (!resultado.ok) {
      respostaErroModeracao(ctx, resultado);
      return true;
    }
    enviarJson(res, 200, {
      bloqueio: serializarBloqueioPublico(ctx.db, resultado.bloqueio, agora),
      mensagem: 'Bloqueio liberado pelo assistente. O conteúdo volta ao estado anterior.',
    });
    return true;
  }

  if (caminho === '/api/v1/moderacao/relatos') {
    if (metodo === 'GET') {
      const relatos = listarRelatosDoAssistente(ctx.db, chave.assistente_id);
      enviarJson(res, 200, { relatos, total: relatos.length });
      return true;
    }
    if (metodo === 'POST') {
      if (!aplicarLimiteApi(ctx, chave, 'api-moderacao', ctx.config.apiLimiteModeracao ?? 30, ctx.config.apiJanelaMinutos ?? 10)) return true;
      const corpo = await lerJson(ctx.req);
      const resultado = criarRelato(ctx.db, corpo, {
        assistenteId: chave.assistente_id,
        donoId: chave.dono_id,
        agora,
      });
      if (!resultado.ok) {
        respostaErroModeracao(ctx, resultado);
        return true;
      }
      enviarJson(res, 201, {
        relato: serializarRelatoPublico(resultado.relato),
        bloqueio: resultado.bloqueio ? serializarBloqueioPublico(ctx.db, resultado.bloqueio, agora) : null,
        mensagem: resultado.avisoBloqueio || 'Relato enviado ao humano. O assistente não executa a decisão final.',
      });
      return true;
    }
    enviarJson(res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota /api/v1/moderacao/relatos não aceita ${metodo}. Use GET para listar seus relatos ou POST para relatar.` },
    });
    return true;
  }

  erroJson(
    res,
    404,
    'rota_nao_encontrada',
    `A rota ${metodo} ${caminho} não existe na API de moderação. Use GET /api/v1/moderacao/pendencias, POST /api/v1/moderacao/bloqueios, POST /api/v1/moderacao/bloqueios/:id/liberar e POST /api/v1/moderacao/relatos.`,
  );
  return true;
}

export async function tratarApi(ctx) {
  const { metodo, caminho, res } = ctx;
  if (!caminho.startsWith('/api/')) return false;

  if (ROTAS_BASE_COMPLETA.includes(caminho) || ROTAS_FILA_PERGUNTAS.includes(caminho)) {
    return tratarApiServico(ctx);
  }

  const chave = autenticar(ctx);
  if (!chave) return true;

  if (['/api/guide', '/api/v1/guide', '/api/docs', '/api/v1/docs'].includes(caminho)) {
    if (metodo !== 'GET') {
      enviarJson(res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota ${caminho} aceita apenas GET para devolver o guia da API em inglês.` },
      });
      return true;
    }
    enviarJson(res, 200, gerarGuiaApi());
    return true;
  }

  if (caminho.startsWith('/api/v1/moderacao')) {
    return tratarModeracaoApi(ctx, chave);
  }

  if (caminho === '/api/v1/artigos') {
    if (metodo === 'GET') {
      if (!exigirPermissao(ctx, chave, 'artigos:ler')) return true;
      await listarArtigosApi(ctx, chave);
      return true;
    }
    if (metodo === 'POST') {
      if (!exigirPermissao(ctx, chave, 'artigos:escrever')) return true;
      await criarArtigoApi(ctx, chave);
      return true;
    }
    enviarJson(res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota /api/v1/artigos não aceita ${metodo}. Use GET para listar ou POST para criar um rascunho.` },
    });
    return true;
  }

  const comentarioMatch = caminho.match(/^\/api\/v1\/artigos\/(\d+)\/comentarios$/);
  if (comentarioMatch) {
    const id = Number(comentarioMatch[1]);
    if (metodo === 'POST') {
      if (!exigirPermissao(ctx, chave, 'comentarios:escrever')) return true;
      await criarComentarioApi(ctx, chave, id);
      return true;
    }
    enviarJson(res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota /api/v1/artigos/${id}/comentarios não aceita ${metodo}. Use POST para enviar um comentário.` },
    });
    return true;
  }

  const artigoMatch = caminho.match(/^\/api\/v1\/artigos\/(\d+)$/);
  if (artigoMatch) {
    const id = Number(artigoMatch[1]);
    if (metodo === 'GET') {
      if (!exigirPermissao(ctx, chave, 'artigos:ler')) return true;
      await obterArtigoApi(ctx, chave, id);
      return true;
    }
    if (metodo === 'PUT' || metodo === 'PATCH') {
      if (!exigirPermissao(ctx, chave, 'artigos:escrever')) return true;
      await atualizarArtigoApi(ctx, chave, id);
      return true;
    }
    enviarJson(res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: `A rota /api/v1/artigos/${id} não aceita ${metodo}. Use GET para ler, PUT ou PATCH para editar.` },
    });
    return true;
  }

  erroJson(
    res,
    404,
    'rota_nao_encontrada',
    `A rota ${metodo} ${caminho} não existe na API. Leia o guia completo em GET /api/guide com sua chave de API.`,
  );
  return true;
}
