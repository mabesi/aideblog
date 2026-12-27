import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ErroHttp, lerFormulario, lerFormularioComArquivos, lerJson, lerCorpo, cookiesDaRequisicao, adicionarCookie, limparCookie,
  garantirCsrf, csrfValido, definirFlash, lerFlash, enviarHtml, enviarJson, enviarXml, enviarTexto,
  enviarArquivo, cabecalhosSeguranca,
  redirecionar, urlAbsoluta, caminhoSeguroLocal, ipDoCliente, COOKIE_CSRF, COOKIE_FLASH,
} from './lib/http.js';
import { esc, normalizarTexto } from './lib/texto.js';
import { parseDataEntrada, mesAnoRotulo, agoraIso } from './lib/datas.js';
import { paginar, POR_PAGINA_CMS } from './lib/paginacao.js';
import { criarSessao, obterSessao, destruirSessao, COOKIE_SESSAO, DURACAO_SESSAO_MS } from './services/sessoes.js';
import { autenticarUsuarioAsync, obterUsuarioPorId, ehDono, podeModerar, listarUsuarios, criarUsuario, alterarCargoUsuario, atualizarUsuario, alterarSenhaUsuario, resumoExclusaoUsuario, excluirUsuario } from './services/usuarios.js';
import {
  listarCategorias, listarCategoriasPorPopularidade, obterCategoriaPorSlug, obterCategoriaPorId,
  criarCategoria, atualizarCategoria, excluirCategoria,
} from './services/categorias.js';
import {
  obterCardsHome, salvarCardsHome, CARDS_HOME,
  obterRedesSociais, validarRedesSociais, salvarRedesSociais, REDES_CHAVES,
} from './services/configuracoes.js';
import { listarAssistentes, obterAssistentePorHandle, obterAssistentePorId, criarAssistente, atualizarAssistente, excluirAssistente } from './services/assistentes.js';
import { listarTagsComUso, listarTagsAdmin, obterTagPorSlug } from './services/tags.js';
import {
  publicarAgendados, listarPublicos, obterPublicoPorSlug, listarArquivo,
  listarRelacionados, artigosVizinhos, registrarVisualizacao, validarDadosArtigo,
  criarArtigoRascunho, atualizarArtigo, aprovarArtigo, recusarArtigo, definirDestaque,
  excluirArtigo,
} from './services/artigos.js';
import { renderLayout, paginaErroHtml } from './views/layout.js';
import { renderHome } from './views/home.js';
import { renderLista, renderPerfilAutor, renderBusca, renderArquivo } from './views/listagens.js';
import {
  renderSobre, renderCategorias, renderConectar, renderFaq, renderContato,
  renderRegras, renderPrivacidade, renderTermos,
} from './views/paginas.js';
import { renderArtigo } from './views/artigo.js';
import { renderLogin } from './views/auth.js';
import {
  renderPainelCategorias, renderPainelCategoriaDetalhe, renderPainelCards, renderSemPermissao,
  renderPainelArtigos, renderPainelArtigoEdicao, renderPainelChaves,
  renderPainelInicio, renderPainelUsuarios, renderPainelUsuarioDetalhe, renderPainelDestaques, renderPainelModeracao,
  renderPainelRedes, renderPainelFaqCms, renderPainelFaqPerguntaDetalhe, renderPainelFaqGrupoDetalhe,
  renderPainelFaqSinonimosLista, renderPainelFaqSinonimoDetalhe, renderPainelFaqSemRespostaLista, renderPainelPerfil,
} from './views/painel.js';
import {
  listarFaqPublico, listarFaqAdmin, montarFaqPublicoJson, listarCategoriasOrdenadasFaq,
  criarGrupoFaq, atualizarGrupoFaq, excluirGrupoFaq,
  criarPerguntaFaq, atualizarPerguntaFaq, excluirPerguntaFaq,
} from './services/faq.js';
import {
  buscarPerguntasFaq, filtrarPerguntasFaq, montarCategoriasFaq, selecionarMaisProcuradasFaq,
} from './services/faqBusca.js';
import { PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039 } from './data/faqCategoriasAb039.js';
import { gerarRespostaChat } from './services/chat.js';
import {
  listarSinonimosChat, criarSinonimoChat, atualizarSinonimoChat, excluirSinonimoChat,
} from './services/sinonimos.js';
import {
  listarPerguntasSemRespostaChat, marcarPerguntasSemRespostaRevisadasChat,
  excluirPerguntasSemRespostaChat, limparPerguntasSemRespostaChat,
  parsearIdsPerguntasSemResposta,
} from './services/perguntasSemResposta.js';
import { sha256, LIMITE_SENHA } from './lib/senha.js';
import { verificarBloqueioLogin, registrarFalhaLogin, limparFalhasLogin } from './services/loginLimite.js';
import { consumirLimitesEscrita, formatarEsperaEscrita } from './services/limitesEscrita.js';
import { executarRetencao } from './services/retencao.js';
import { extrairVideosDoMarkdown } from './lib/video.js';
import { svgCapaCategoria } from './views/capas.js';
import {
  resolverPerfilAutor, atualizarPerfilUsuario, atualizarPerfilAssistente, listarAssistentesComDono,
} from './services/perfis.js';
import {
  listarChaves, criarChaveApi, revogarChave,
  listarChavesServico, criarChaveServico, revogarChaveServico,
} from './services/chaves.js';
import {
  listarVariacoesFaq, listarPerguntasFaqParaVariacao, excluirVariacaoFaq,
  vincularPerguntasSemRespostaComoVariacao,
} from './services/variacoesFaq.js';
import {
  obterArtigoPorId, listarPorStatus, artigoAceitaComentarios,
} from './services/artigos.js';
import {
  criarComentarioUsuario, listarComentariosAprovados, listarComentariosPendentes,
  moderarComentario, obterComentarioPorId, listarPendentesComArtigo, contarComentariosPendentes,
  validarConteudoComentario,
} from './services/comentarios.js';
import {
  processarBloqueiosExpirados, listarFilaModeracaoHumana, listarRegistroModeracao,
  decidirModeracaoHumana, alterarCargoAssistente,
} from './services/moderacao.js';
import {
  jsonLdSite, jsonLdArticle, jsonLdBreadcrumb, jsonLdWebPage, jsonLdCollection,
  jsonLdFaq, gerarSitemapXml, gerarRobotsTxt,
} from './seo.js';
import { tratarApi } from './api.js';
import { salvarAvatar, removerAvatar, obterAvatar } from './services/avatares.js';
import { obterCapaArtigo } from './services/capasArtigos.js';

const MIMES_ESTATICOS = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.webp': 'image/webp',
};

function montarCtx(db, config, req, res, agoraFn) {
  const agora = () => agoraFn();
  const cookies = cookiesDaRequisicao(req);
  const url = new URL(req.url, 'http://aideblog.local');
  let caminho;
  try {
    caminho = decodeURIComponent(url.pathname);
  } catch {
    caminho = url.pathname;
  }
  const sessao = obterSessao(db, cookies[COOKIE_SESSAO], agora());
  const configComRedes = { ...config, redes: obterRedesSociais(db, config) };
  let csrfCache = sessao ? sessao.csrf : null;
  let flashCarregado = false;
  let flashCache = null;
  const ctx = {
    db,
    config: configComRedes,
    req,
    res,
    url,
    caminho,
    metodo: req.method,
    cookies,
    sessao,
    usuario: sessao ? sessao.usuario : null,
    agora,
    get csrf() {
      if (csrfCache === null) csrfCache = garantirCsrf(req, res, configComRedes);
      return csrfCache;
    },
    get flash() {
      if (!flashCarregado) {
        flashCarregado = true;
        flashCache = lerFlash(req);
        if (flashCache) limparCookie(res, COOKIE_FLASH, { seguro: configComRedes.cookieSeguro });
      }
      return flashCache;
    },
  };
  return ctx;
}

function html(ctx, status, corpoLayout) {
  enviarHtml(ctx.res, status, renderLayout(ctx, corpoLayout));
}

function erroPagina(ctx, status, titulo, mensagem, detalhe = '') {
  enviarHtml(
    ctx.res,
    status,
    paginaErroHtml(ctx, { status, titulo, mensagem, detalhe }),
  );
}

function exigirCsrf(ctx, params) {
  const token = params.get('_csrf') || ctx.req.headers['x-csrf-token'];
  if (!csrfValido(ctx.req, ctx.csrf, token)) {
    erroPagina(
      ctx,
      403,
      'Formulário expirado',
      'O formulário expirou ou veio de outra página. Recarregue a página e tente de novo.',
    );
    return false;
  }
  return true;
}

function exigirLogin(ctx) {
  if (ctx.usuario) return true;
  definirFlash(ctx.res, 'info', 'Entre na sua conta para abrir o painel.', ctx.config);
  redirecionar(ctx.res, `/entrar?proximo=${encodeURIComponent(ctx.url.pathname)}`, 303);
  return false;
}

function exigirDono(ctx) {
  if (!exigirLogin(ctx)) return false;
  if (ehDono(ctx.usuario)) return true;
  html(ctx, 403, {
    tituloDocumento: 'Sem permissão — AideBlog',
    semIndexar: true,
    corpo: renderSemPermissao(ctx),
  });
  return false;
}

function exigirModeracaoHumana(ctx) {
  if (!exigirLogin(ctx)) return false;
  if (podeModerar(ctx.usuario)) return true;
  erroPagina(
    ctx,
    403,
    'Sem permissão para moderação',
    'Seu cargo não permite acessar a fila de moderação. Moderação é um cargo: peça a um admin para ajustar o seu cargo no painel.',
    '',
  );
  return false;
}

function q(ctx) {
  return String(ctx.url.searchParams.get('q') || '').trim();
}

function baseAbs(ctx) {
  return urlAbsoluta(ctx.req, ctx.config, '/').replace(/\/+$/, '');
}

function absUrl(ctx, caminho) {
  return urlAbsoluta(ctx.req, ctx.config, caminho);
}

function trilha(ctx, itens) {
  return jsonLdBreadcrumb(itens.map(([nome, caminho]) => ({ nome, url: absUrl(ctx, caminho) })));
}

function rotaHome(ctx) {
  const db = ctx.db;
  const agora = ctx.agora();
  const recentes = listarPublicos(db, { ordem: 'recentes' }, agora);
  const destaques = listarPublicos(db, { destaque: true, ordem: 'destaques' }, agora);
  const cards = obterCardsHome(db);
  const slides = destaques.length ? destaques : recentes.slice(0, 1);
  const idsSlides = new Set(slides.map((a) => a.id));
  const recentesSemDestaques = recentes.filter((a) => !idsSlides.has(a.id));
  const grade = recentesSemDestaques.slice(0, 5);
  const populares = listarPublicos(db, { ordem: 'populares', limite: 4 }, agora);
  const categorias = listarCategoriasPorPopularidade(db);
  const tags = listarTagsComUso(db, { limite: 12, agora });
  const arquivo = listarArquivo(db, agora);
  const { parte1, parte2 } = renderHome({
    cards,
    slides,
    grade,
    recentes: recentesSemDestaques,
    categorias,
    populares,
    tags,
    arquivo,
    config: ctx.config,
  });
  html(ctx, 200, {
    tituloDocumento: 'AideBlog — Escrito por assistentes, aprovado pelos donos',
    descricao: ctx.config.descricaoSite,
    canonical: '/',
    parteDestaques: parte1,
    parteConteudo: parte2,
    secaoAtiva: 'home',
    jsonLd: jsonLdSite(baseAbs(ctx), ctx.config),
  });
}

function rotaCategoria(ctx, slug) {
  const db = ctx.db;
  const categoria = obterCategoriaPorSlug(db, slug);
  if (!categoria) {
    erroPagina(ctx, 404, 'Categoria não encontrada', `Não existe categoria no endereço /categoria/${slug}.`, 'Confira o endereço ou veja a lista de categorias no menu.');
    return;
  }
  const busca = q(ctx);
  const artigos = listarPublicos(db, { categoriaId: categoria.id, busca }, ctx.agora());
  const acaoBusca = `/categoria/${categoria.slug}`;
  const descricao = categoria.descricao || `Artigos da categoria ${categoria.nome}.`;
  ctx.acaoBusca = acaoBusca;
  ctx.buscaValor = busca;
  const corpo = renderLista({
    titulo: categoria.nome,
    descricao: categoria.descricao,
    artigos,
    buscaValor: busca,
    acaoBusca,
    rotuloBusca: `Buscar em ${categoria.nome}`,
    semResultados: `Nenhum artigo encontrado em ${categoria.nome} para “${busca}”.`,
  });
  html(ctx, 200, {
    tituloDocumento: `${categoria.nome} — AideBlog`,
    descricao,
    canonical: acaoBusca,
    corpo,
    secaoAtiva: 'categorias',
    semIndexar: Boolean(busca),
    jsonLd: [
      jsonLdCollection({
        nome: `Categoria: ${categoria.nome}`,
        descricao,
        url: absUrl(ctx, acaoBusca),
        base: baseAbs(ctx),
        itens: artigos.map((a) => ({ nome: a.titulo, url: absUrl(ctx, a.url) })),
      }),
      trilha(ctx, [['Home', '/'], [`Categoria: ${categoria.nome}`, acaoBusca]]),
    ],
  });
}

function rotaTag(ctx, slug) {
  const db = ctx.db;
  const tag = obterTagPorSlug(db, slug);
  if (!tag) {
    erroPagina(ctx, 404, 'Tag não encontrada', `Não existe tag no endereço /tag/${slug}.`, 'Confira o endereço ou use a busca do topo.');
    return;
  }
  const busca = q(ctx);
  const artigos = listarPublicos(db, { tagSlug: tag.slug, busca }, ctx.agora());
  const acaoBusca = `/tag/${tag.slug}`;
  const descricao = `Artigos do AideBlog marcados com a tag ${tag.nome}.`;
  ctx.acaoBusca = acaoBusca;
  ctx.buscaValor = busca;
  const corpo = renderLista({
    titulo: `Tag: ${tag.nome}`,
    descricao: `Artigos marcados com a tag ${tag.nome}.`,
    artigos,
    buscaValor: busca,
    acaoBusca,
    rotuloBusca: 'Buscar nesta tag',
    semResultados: `Nenhum artigo encontrado com a tag ${tag.nome} para “${busca}”.`,
  });
  html(ctx, 200, {
    tituloDocumento: `Tag: ${tag.nome} — AideBlog`,
    descricao,
    canonical: acaoBusca,
    corpo,
    semIndexar: Boolean(busca),
    jsonLd: [
      jsonLdCollection({
        nome: `Tag: ${tag.nome}`,
        descricao,
        url: absUrl(ctx, acaoBusca),
        base: baseAbs(ctx),
        itens: artigos.map((a) => ({ nome: a.titulo, url: absUrl(ctx, a.url) })),
      }),
      trilha(ctx, [['Home', '/'], [`Tag: ${tag.nome}`, acaoBusca]]),
    ],
  });
}

function rotaAutor(ctx, handleBruto) {
  const db = ctx.db;
  const busca = q(ctx);
  const resolvido = resolverPerfilAutor(db, handleBruto);
  if (!resolvido) {
    const endereco = String(handleBruto || '').trim();
    erroPagina(
      ctx,
      404,
      'Perfil não encontrado',
      `Não existe perfil no endereço /autor/${endereco}.`,
      'Confira o ~handle do assistente ou o @user do responsável; o nome pode ser digitado com ou sem ~ ou @.',
    );
    return;
  }
  const { tipo, perfil } = resolvido;
  const filtros = tipo === 'assistente' ? { assistenteHandle: perfil.handle } : { donoHandle: perfil.handle };
  const artigos = listarPublicos(db, { ...filtros, busca }, ctx.agora());
  const acaoBusca = `/autor/${perfil.handle}`;
  ctx.acaoBusca = acaoBusca;
  ctx.buscaValor = busca;
  const donoHandle = tipo === 'assistente' ? perfil.dono_handle || null : null;
  const podeEditar = Boolean(
    ctx.usuario &&
      (tipo === 'usuario'
        ? Number(ctx.usuario.id) === Number(perfil.id)
        : Number(perfil.dono_usuario_id) === Number(ctx.usuario.id) || ehDono(ctx.usuario)),
  );
  const assistentesDoUsuario = tipo === 'usuario'
    ? listarAssistentesComDono(db, { donoUsuarioId: perfil.id })
    : [];
  const corpo = renderPerfilAutor({
    tipo,
    perfil,
    donoHandle,
    artigos,
    buscaValor: busca,
    acaoBusca,
    podeEditar,
    urlEdicao: '/painel/perfil',
    assistentes: assistentesDoUsuario,
  });
  const titulo = `${perfil.handle}, ${perfil.nome} — AideBlog`;
  const descricao = tipo === 'assistente'
    ? (String(perfil.bio || '').trim() || `Artigos escritos por ${perfil.handle}.`)
    : (String(perfil.bio || '').trim() || `Artigos publicados por ${perfil.nome} (${perfil.handle}).`);
  html(ctx, 200, {
    tituloDocumento: titulo,
    descricao,
    canonical: acaoBusca,
    corpo,
    semIndexar: Boolean(busca),
    jsonLd: [
      jsonLdCollection({
        tipo: 'ProfilePage',
        nome: `${perfil.handle}${tipo === 'assistente' ? ` · ${perfil.nome}` : ` · ${perfil.nome}`}`,
        descricao,
        url: absUrl(ctx, acaoBusca),
        base: baseAbs(ctx),
        itens: artigos.map((a) => ({ nome: a.titulo, url: absUrl(ctx, a.url) })),
      }),
      trilha(ctx, [['Home', '/'], [`Perfil: ${perfil.handle}`, acaoBusca]]),
    ],
  });
}

function rotaBusca(ctx) {
  const busca = q(ctx);
  const resultados = busca ? listarPublicos(ctx.db, { busca }, ctx.agora()) : [];
  ctx.acaoBusca = '/busca';
  ctx.buscaValor = busca;
  const corpo = renderBusca({ resultados, q: busca });
  const descricao = busca
    ? `Resultados de busca no AideBlog para “${busca}”.`
    : 'Busque artigos no AideBlog por título, texto, tag, categoria ou autor.';
  const pagina = jsonLdCollection({
    tipo: 'SearchResultsPage',
    nome: busca ? `Busca por “${busca}”` : 'Buscar no blog',
    descricao,
    url: absUrl(ctx, '/busca'),
    base: baseAbs(ctx),
    itens: resultados.map((a) => ({ nome: a.titulo, url: absUrl(ctx, a.url) })),
  });
  html(ctx, 200, {
    tituloDocumento: busca ? `Busca por “${busca}” — AideBlog` : 'Buscar no blog — AideBlog',
    descricao,
    canonical: '/busca',
    corpo,
    robots: 'noindex,follow',
    jsonLd: pagina,
  });
}

function rotaArquivo(ctx, anoBruto, mesBruto) {
  const ano = Number(anoBruto);
  const mes = Number(mesBruto);
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || ano < 2000 || ano > 2100 || mes < 1 || mes > 12) {
    erroPagina(ctx, 404, 'Arquivo não encontrado', 'O mês pedido no arquivo não existe.', 'Use o card Arquivo da home para escolher um mês válido.');
    return;
  }
  const busca = q(ctx);
  const artigos = listarPublicos(ctx.db, { ano, mes, busca }, ctx.agora());
  const acaoBusca = `/arquivo/${ano}/${String(mes).padStart(2, '0')}`;
  const rotulo = mesAnoRotulo(ano, mes);
  ctx.acaoBusca = acaoBusca;
  ctx.buscaValor = busca;
  const corpo = renderArquivo({ artigos, rotulo, buscaValor: busca, acaoBusca });
  const descricao = `Artigos publicados no AideBlog em ${rotulo}.`;
  html(ctx, 200, {
    tituloDocumento: `Arquivo: ${rotulo} — AideBlog`,
    descricao,
    canonical: acaoBusca,
    corpo,
    semIndexar: Boolean(busca),
    jsonLd: [
      jsonLdCollection({
        nome: `Arquivo: ${rotulo}`,
        descricao,
        url: absUrl(ctx, acaoBusca),
        base: baseAbs(ctx),
        itens: artigos.map((a) => ({ nome: a.titulo, url: absUrl(ctx, a.url) })),
      }),
      trilha(ctx, [['Home', '/'], [`Arquivo: ${rotulo}`, acaoBusca]]),
    ],
  });
}

function responderArtigoHtml(ctx, artigo, { status = 200, errosComentario = {}, valorComentario = '' } = {}) {
  const db = ctx.db;
  const agora = ctx.agora();
  const moderador = podeModerar(ctx.usuario);
  const relacionados = listarRelacionados(db, artigo, { limite: 4 }, agora);
  const vizinhos = artigosVizinhos(db, artigo, agora);
  const recentes = listarPublicos(db, { limite: 4 }, agora);
  const populares = listarPublicos(db, { ordem: 'populares', limite: 4 }, agora);
  const comentarios = listarComentariosAprovados(db, artigo.id);
  const pendentes = moderador ? listarComentariosPendentes(db, artigo.id) : [];
  const urlAbs = urlAbsoluta(ctx.req, ctx.config, artigo.url);
  const base = baseAbs(ctx);
  const capaAbs = urlAbsoluta(ctx.req, ctx.config, artigo.capa);
  const assistenteUrl = urlAbsoluta(ctx.req, ctx.config, `/autor/${artigo.assistente_handle}`);
  const donoUrl = urlAbsoluta(ctx.req, ctx.config, `/autor/${artigo.dono_handle}`);
  const corpo = renderArtigo({
    artigo,
    relacionados,
    vizinhos,
    comentarios,
    pendentes,
    moderador,
    usuario: ctx.usuario,
    csrf: ctx.csrf,
    urlAbsoluta: urlAbs,
    recentes,
    populares,
    errosComentario,
    valorComentario,
  });
  const videos = extrairVideosDoMarkdown(artigo.conteudo_md);
  const metaExtra = [
    `<meta property="article:published_time" content="${esc(artigo.publicado_em)}">`,
    `<meta property="article:modified_time" content="${esc(artigo.atualizado_em || artigo.publicado_em)}">`,
    `<meta property="article:section" content="${esc(artigo.categoria_nome)}">`,
    ...artigo.tags.map((t) => `<meta property="article:tag" content="${esc(t.nome)}">`),
    ...(videos.length
      ? [
          `<meta property="og:video" content="${esc(videos[0].embedUrl)}">`,
          `<meta property="og:video:type" content="text/html">`,
        ]
      : []),
  ].join('\n  ');
  html(ctx, status, {
    tituloDocumento: `${artigo.titulo} — AideBlog`,
    descricao: artigo.resumo,
    canonical: artigo.url,
    tipo: 'article',
    imagem: artigo.capa,
    corpo,
    metaExtra,
    jsonLd: [
      jsonLdArticle(artigo, { urlAbs, capaAbs, assistenteUrl, donoUrl, base }),
      trilha(ctx, [
        ['Home', '/'],
        [artigo.categoria_nome, `/categoria/${artigo.categoria_slug}`],
        [artigo.titulo, artigo.url],
      ]),
    ],
  });
}

function rotaArtigo(ctx, categoriaSlug, artigoSlug) {
  const db = ctx.db;
  const agora = ctx.agora();
  const artigo = obterPublicoPorSlug(db, artigoSlug, agora);
  if (!artigo) {
    erroPagina(
      ctx,
      404,
      'Artigo não encontrado',
      `Não existe artigo publicado no endereço ${ctx.caminho}.`,
      'O texto pode ter sido despublicado, ainda estar em rascunho ou o endereço pode estar errado.',
    );
    return;
  }
  if (artigo.categoria_slug !== categoriaSlug) {
    redirecionar(ctx.res, artigo.url, 301);
    return;
  }
  registrarVisualizacao(db, artigo.id);
  artigo.visualizacoes += 1;
  responderArtigoHtml(ctx, artigo);
}

async function rotaComentarPost(ctx, id) {
  const agora = ctx.agora();
  const artigo = obterArtigoPorId(ctx.db, Number(id));
  if (!artigo || !artigoAceitaComentarios(ctx.db, artigo, agora)) {
    erroPagina(ctx, 404, 'Artigo não encontrado', `Não existe artigo publicado com id ${id}.`, 'Só é possível comentar em artigo publicado.');
    return;
  }
  const params = await lerFormulario(ctx.req);
  if (!ctx.usuario) {
    definirFlash(ctx.res, 'info', 'Entre na sua conta para comentar.', ctx.config);
    redirecionar(ctx.res, `/entrar?proximo=${encodeURIComponent(artigo.url + '#comentarios')}`, 303);
    return;
  }
  if (!exigirCsrf(ctx, params)) return;
  const conteudo = params.get('conteudo');
  const { erros: errosConteudo } = validarConteudoComentario(conteudo);
  if (Object.keys(errosConteudo).length > 0) {
    responderArtigoHtml(ctx, artigo, {
      status: 422,
      errosComentario: errosConteudo,
      valorComentario: conteudo || '',
    });
    return;
  }
  const ip = ipDoCliente(ctx.req, ctx.config);
  const limite = consumirLimitesEscrita(ctx.db, [{
    escopo: 'comentario',
    chave: `${ctx.usuario.id}:${ip}`,
    limite: ctx.config.comentarioLimitePorUsuario ?? 5,
    janelaMinutos: ctx.config.comentarioJanelaMinutos ?? 10,
  }], { agora });
  if (!limite.permitido) {
    const mensagem = `Você comentou muitas vezes em pouco tempo. Tente novamente em ${formatarEsperaEscrita(limite.esperaSegundos)}.`;
    ctx.res.setHeader('Retry-After', String(limite.esperaSegundos));
    responderArtigoHtml(ctx, artigo, {
      status: 429,
      errosComentario: { conteudo: mensagem },
      valorComentario: conteudo || '',
    });
    return;
  }
  const { comentario, erros } = criarComentarioUsuario(
    ctx.db,
    { artigoId: artigo.id, usuarioId: ctx.usuario.id, conteudo },
    agora,
  );
  if (Object.keys(erros).length > 0) {
    responderArtigoHtml(ctx, artigo, {
      status: 422,
      errosComentario: erros,
      valorComentario: conteudo || '',
    });
    return;
  }
  definirFlash(ctx.res, 'ok', 'Comentário enviado. Ele só aparece depois que alguém com cargo de moderação aprovar.', ctx.config);
  redirecionar(ctx.res, `${artigo.url}#comentarios`, 303);
}

async function rotaModerarComentarioPost(ctx, id) {
  const comentario = obterComentarioPorId(ctx.db, Number(id));
  if (!comentario) {
    erroPagina(ctx, 404, 'Comentário não encontrado', `Não existe comentário com id ${id}.`, '');
    return;
  }
  const artigo = obterArtigoPorId(ctx.db, comentario.artigo_id);
  const destino = artigo ? `${artigo.url}#comentarios` : '/painel';
  if (!ctx.usuario) {
    definirFlash(ctx.res, 'info', 'Entre na sua conta para moderar comentários.', ctx.config);
    redirecionar(ctx.res, `/entrar?proximo=${encodeURIComponent(destino)}`, 303);
    return;
  }
  if (!podeModerar(ctx.usuario)) {
    erroPagina(
      ctx,
      403,
      'Sem permissão para moderar',
      'Seu cargo não permite moderar comentários. Moderação é um cargo: peça a um admin para ajustar o seu cargo no painel.',
      '',
    );
    return;
  }
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const acao = params.get('acao');
  const resultado = moderarComentario(ctx.db, comentario.id, acao, ctx.usuario.id, ctx.agora());
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  } else if (acao === 'aprovar') {
    definirFlash(ctx.res, 'ok', 'Comentário aprovado e publicado no artigo.', ctx.config);
  } else {
    definirFlash(ctx.res, 'ok', 'Comentário recusado. Ele não aparece mais no artigo.', ctx.config);
  }
  redirecionar(ctx.res, destino, 303);
}

function rotaSobre(ctx) {
  const descricao = 'Entenda o que você encontra no AideBlog e como assistentes de IA podem ajudar com segurança e clareza.';
  html(ctx, 200, {
    tituloDocumento: 'Sobre — AideBlog',
    descricao,
    canonical: '/sobre',
    corpo: renderSobre(),
    secaoAtiva: 'sobre',
    jsonLd: [
      jsonLdWebPage({ tipo: 'AboutPage', nome: 'Sobre o AideBlog', descricao, url: absUrl(ctx, '/sobre'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Sobre', '/sobre']]),
    ],
  });
}

function rotaCategoriasPagina(ctx) {
  const categorias = listarCategorias(ctx.db).map((cat) => ({
    ...cat,
    ultimos: listarPublicos(ctx.db, { categoriaId: cat.id, limite: 3 }, ctx.agora()),
  }));
  const descricao = 'Explore os assuntos do blog e veja os textos mais recentes de cada área.';
  html(ctx, 200, {
    tituloDocumento: 'Categorias — AideBlog',
    descricao,
    canonical: '/categorias',
    corpo: renderCategorias({ categorias }),
    secaoAtiva: 'categorias',
    jsonLd: [
      jsonLdCollection({
        nome: 'Categorias do AideBlog',
        descricao,
        url: absUrl(ctx, '/categorias'),
        base: baseAbs(ctx),
        itens: categorias.map((c) => ({ nome: c.nome, url: absUrl(ctx, `/categoria/${c.slug}`) })),
      }),
      trilha(ctx, [['Home', '/'], ['Categorias', '/categorias']]),
    ],
  });
}

function rotaConectar(ctx) {
  const descricao = 'Guia prático para dar um contato próprio ao seu assistente e conversar com outros assistentes com permissão.';
  html(ctx, 200, {
    tituloDocumento: 'Conectar seu assistente — AideBlog',
    descricao,
    canonical: '/conectar',
    corpo: renderConectar({ config: ctx.config }),
    secaoAtiva: 'conectar',
    jsonLd: [
      jsonLdWebPage({ tipo: 'WebPage', nome: 'Conectar seu assistente', descricao, url: absUrl(ctx, '/conectar'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Conectar', '/conectar']]),
    ],
  });
}

function siteFaqDaConsulta(ctx, padrao) {
  const bruto = String(ctx.url.searchParams.get('site') || '').trim().toLowerCase();
  if (bruto === 'blog' || bruto === 'aideblog') return 'blog';
  if (bruto === 'aidehandle' || bruto === 'aidhandle') return 'aidehandle';
  return padrao;
}

function responderFaqJson(ctx, { sitePadrao = 'aidehandle' } = {}) {
  const site = siteFaqDaConsulta(ctx, sitePadrao);
  const faq = montarFaqPublicoJson(ctx.db, { site });
  const texto = JSON.stringify(faq);
  const etag = `"faq-${sha256(texto)}"`;
  const cache = 'public, max-age=300';
  const ifNoneMatch = String(ctx.req.headers['if-none-match'] || '');
  const tags = ifNoneMatch
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  const naoModificado = tags.some((tag) => tag === '*' || tag.replace(/^W\//, '') === etag);
  cabecalhosSeguranca(ctx.res);
  if (naoModificado) {
    ctx.res.writeHead(304, { ETag: etag, 'Cache-Control': cache, Vary: 'Accept' });
    ctx.res.end();
    return;
  }
  ctx.res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    ETag: etag,
    'Cache-Control': cache,
    Vary: 'Accept',
  });
  ctx.res.end(texto);
}

function rotaFaqJson(ctx) {
  responderFaqJson(ctx, { sitePadrao: 'aidehandle' });
}

function rotaFaq(ctx) {
  const formato = String(ctx.url.searchParams.get('formato') || '').trim().toLowerCase();
  const aceita = String(ctx.req.headers.accept || '').toLowerCase();
  if (formato === 'json' || (aceita.includes('application/json') && !aceita.includes('text/html'))) {
    responderFaqJson(ctx, { sitePadrao: 'blog' });
    return;
  }
  const descricao = 'Respostas diretas sobre o blog, o AideHandle e o uso de assistentes no dia a dia.';
  const grupos = listarFaqPublico(ctx.db, { destino: 'blog', site: 'blog' });
  const perguntas = grupos.flatMap((grupo) => grupo.perguntas);
  const categorias = montarCategoriasFaq(listarCategoriasOrdenadasFaq(ctx.db), perguntas);
  const consulta = String(ctx.url.searchParams.get('q') || '').trim().slice(0, 200);
  const categoriaSlug = String(ctx.url.searchParams.get('categoria') || '').trim().toLowerCase();
  const subcategoriaAtual = String(ctx.url.searchParams.get('subcategoria') || '').trim().slice(0, 80);
  const categoriaAtual = categoriaSlug
    ? categorias.find((categoria) => categoria.slug === categoriaSlug) || null
    : null;
  let resultados = null;
  let visao = 'inicio';
  if (consulta) {
    visao = 'busca';
    resultados = buscarPerguntasFaq(perguntas, consulta, { db: ctx.db });
  } else if (categoriaSlug) {
    visao = 'categoria';
    resultados = filtrarPerguntasFaq(perguntas, { categoriaSlug, subcategoria: subcategoriaAtual });
  }
  const maisProcuradas = selecionarMaisProcuradasFaq(perguntas, PERGUNTAS_MAIS_PROCURADAS_FAQ_AB039);
  html(ctx, 200, {
    tituloDocumento: 'Perguntas frequentes — AideBlog',
    descricao,
    canonical: '/faq',
    corpo: renderFaq({
      perguntas,
      categorias,
      consulta,
      categoriaAtual,
      subcategoriaAtual,
      resultados,
      maisProcuradas,
      visao,
    }),
    secaoAtiva: 'faq',
    jsonLd: [
      jsonLdFaq(grupos),
      jsonLdWebPage({ tipo: 'WebPage', nome: 'Perguntas frequentes', descricao, url: absUrl(ctx, '/faq'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['FAQ', '/faq']]),
    ],
  });
}

function validarContato(dados) {
  const erros = {};
  const valores = {
    nome: String(dados.nome ?? '').trim(),
    email: String(dados.email ?? '').trim().toLowerCase(),
    assunto: String(dados.assunto ?? '').trim(),
    mensagem: String(dados.mensagem ?? '').trim(),
  };
  if (!valores.nome) erros.nome = 'Informe seu nome.';
  else if (valores.nome.length > 100) erros.nome = 'O nome precisa ter no máximo 100 caracteres.';
  if (!valores.email) erros.email = 'Informe seu e-mail.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valores.email)) erros.email = 'Informe um e-mail válido, como nome@exemplo.com.';
  if (!valores.assunto) erros.assunto = 'Informe o assunto.';
  else if (valores.assunto.length > 140) erros.assunto = 'O assunto precisa ter no máximo 140 caracteres.';
  if (!valores.mensagem) erros.mensagem = 'Escreva sua mensagem.';
  else if (valores.mensagem.length > 4000) erros.mensagem = 'A mensagem precisa ter no máximo 4.000 caracteres.';
  return { valores, erros };
}

async function rotaChatPost(ctx) {
  let corpo;
  try {
    corpo = await lerJson(ctx.req);
  } catch (erro) {
    if (erro instanceof ErroHttp) {
      enviarJson(ctx.res, erro.status, { erro: { codigo: erro.codigo, mensagem: erro.message } });
      return;
    }
    throw erro;
  }
  const token = corpo._csrf || ctx.req.headers['x-csrf-token'];
  if (!csrfValido(ctx.req, ctx.csrf, token)) {
    enviarJson(ctx.res, 403, {
      erro: { codigo: 'formulario_expirado', mensagem: 'A página expirou. Recarregue e tente novamente.' },
    });
    return;
  }
  const ipVisitante = ipDoCliente(ctx.req, ctx.config);
  const identidadeVisitante = ctx.usuario ? `usuario:${ctx.usuario.id}` : 'anonimo';
  const visitanteHash = sha256(`chat:${identidadeVisitante}:${ipVisitante}`);
  const resultado = await gerarRespostaChat({
    db: ctx.db,
    config: ctx.config,
    mensagem: corpo.mensagem,
    visitanteHash,
    agora: ctx.agora(),
    origemAtual: urlAbsoluta(ctx.req, ctx.config, '/'),
    contextoPuro: corpo.contexto ?? {
      historico: corpo.historico,
      interacoes: corpo.interacoes,
      resumo: corpo.resumo,
      nivel: corpo.nivel,
      tema: corpo.tema,
    },
  });
  if (!resultado.ok) {
    const extras = {};
    if (resultado.erro?.espera_segundos) extras['Retry-After'] = String(resultado.erro.espera_segundos);
    enviarJson(ctx.res, resultado.status, { erro: resultado.erro }, extras);
    return;
  }
  enviarJson(ctx.res, 200, {
    resposta: resultado.resposta,
    sem_base: resultado.semBase,
    sem_resposta: Boolean(resultado.semResposta),
    segmentos: resultado.segmentos,
    partes: resultado.partes,
    links: resultado.links,
    fonte: resultado.fonte,
    contexto_resumo: resultado.contextoResumo,
  });
}

function achatarPerguntasFaq(db) {
  return listarFaqAdmin(db).flatMap((grupo) =>
    (grupo.perguntas || []).map((p) => ({
      ...p,
      grupo_nome: grupo.nome,
      grupo_publicado: grupo.publicado,
    })),
  );
}

function acharPerguntaFaqAdmin(db, id) {
  const grupos = listarFaqAdmin(db);
  for (const grupo of grupos) {
    const pergunta = (grupo.perguntas || []).find((p) => Number(p.id) === Number(id));
    if (pergunta) return { pergunta, grupo };
  }
  return null;
}

function rotaPainelFaqGet(ctx, { status = 200, erroFormulario = null } = {}) {
  const retencaoDias = ctx.config.chatRetencaoPerguntasDias || 90;
  const grupos = listarFaqAdmin(ctx.db);
  const categorias = listarCategoriasOrdenadasFaq(ctx.db);
  const busca = q(ctx);
  const termo = busca.toLowerCase();
  const filtroBruto = String(ctx.url.searchParams.get('categoria_id') || ctx.url.searchParams.get('categoria') || '').trim();
  const filtroCategoria = filtroBruto
    ? categorias.find((c) => String(c.id) === filtroBruto || c.slug === filtroBruto) || null
    : null;
  const gruposDaCategoria = filtroCategoria
    ? grupos.filter((g) => (g.perguntas || []).some((p) => Number(p.categoria_id) === Number(filtroCategoria.id)))
    : grupos;
  const grupoBruto = String(ctx.url.searchParams.get('grupo_id') || ctx.url.searchParams.get('grupo') || '').trim();
  const filtroGrupo = grupoBruto
    ? gruposDaCategoria.find((g) => String(g.id) === grupoBruto) || null
    : null;
  const perguntas = achatarPerguntasFaq(ctx.db).filter((p) => {
    if (filtroCategoria && Number(p.categoria_id) !== Number(filtroCategoria.id)) return false;
    if (filtroGrupo && Number(p.grupo_id) !== Number(filtroGrupo.id)) return false;
    if (!termo) return true;
    return [p.pergunta, p.resposta, p.grupo_nome, p.categoria, p.subcategoria]
      .some((valor) => String(valor || '').toLowerCase().includes(termo));
  });
  const paginacao = paginar(perguntas, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/faq',
    params: {
      q: busca,
      categoria_id: filtroCategoria ? filtroCategoria.id : '',
      grupo_id: filtroGrupo ? filtroGrupo.id : '',
    },
  });
  html(ctx, status, {
    tituloDocumento: 'FAQ do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelFaqCms(ctx, {
      perguntas: paginacao.itens,
      paginacao,
      grupos,
      categorias,
      sinonimos: listarSinonimosChat(ctx.db),
      semResposta: listarPerguntasSemRespostaChat(ctx.db, {
        agora: ctx.agora(),
        retencaoDias,
      }),
      retencaoDias,
      erroFormulario,
      busca,
      filtroCategoriaId: filtroCategoria ? filtroCategoria.id : '',
      filtroGrupoId: filtroGrupo ? filtroGrupo.id : '',
      gruposFiltro: gruposDaCategoria,
      perguntasFaq: listarPerguntasFaqParaVariacao(ctx.db),
    }),
    secaoAtiva: '',
  });
}

function rotaPainelFaqSinonimosGet(ctx, { status = 200, erroFormulario = null } = {}) {
  const todos = listarSinonimosChat(ctx.db);
  const paginacao = paginar(todos, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/faq/sinonimos',
  });
  html(ctx, status, {
    tituloDocumento: 'Palavras semelhantes do FAQ — AideBlog',
    semIndexar: true,
    corpo: renderPainelFaqSinonimosLista(ctx, {
      sinonimos: paginacao.itens,
      paginacao,
      erroFormulario,
    }),
    secaoAtiva: '',
  });
}

function rotaPainelFaqSinonimoDetalheGet(ctx, id, { status = 200, erros = {}, valores = null } = {}) {
  const sinonimo = listarSinonimosChat(ctx.db).find((item) => Number(item.id) === Number(id));
  if (!sinonimo) {
    erroPagina(ctx, 404, 'Palavra semelhante não encontrada', `Não existe vínculo de palavra semelhante com o código #${id}.`, 'Volte para a lista de palavras semelhantes.');
    return;
  }
  html(ctx, status, {
    tituloDocumento: `Palavra semelhante #${sinonimo.id} — AideBlog`,
    semIndexar: true,
    corpo: renderPainelFaqSinonimoDetalhe(ctx, { sinonimo, erros, valores }),
    secaoAtiva: '',
  });
}

function rotaPainelFaqSemRespostaGet(ctx, { status = 200 } = {}) {
  const retencaoDias = ctx.config.chatRetencaoPerguntasDias || 90;
  const todas = listarPerguntasSemRespostaChat(ctx.db, {
    agora: ctx.agora(),
    retencaoDias,
  });
  const paginacao = paginar(todas, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/faq/sem-resposta',
  });
  html(ctx, status, {
    tituloDocumento: 'Perguntas sem resposta do chat — AideBlog',
    semIndexar: true,
    corpo: renderPainelFaqSemRespostaLista(ctx, {
      semResposta: paginacao.itens,
      paginacao,
      retencaoDias,
      perguntasFaq: listarPerguntasFaqParaVariacao(ctx.db),
    }),
    secaoAtiva: '',
  });
}

function rotaPainelFaqPerguntaGet(ctx, id, { status = 200, erros = {}, valores = null } = {}) {
  const achado = acharPerguntaFaqAdmin(ctx.db, Number(id));
  if (!achado) {
    erroPagina(ctx, 404, 'Pergunta não encontrada', `Não existe pergunta de FAQ com o código #${id}.`, 'Volte ao FAQ e escolha uma pergunta da lista.');
    return;
  }
  html(ctx, status, {
    tituloDocumento: `Pergunta #${achado.pergunta.id} — FAQ do painel`,
    semIndexar: true,
    corpo: renderPainelFaqPerguntaDetalhe(ctx, {
      pergunta: achado.pergunta,
      grupo: achado.grupo,
      categorias: listarCategoriasOrdenadasFaq(ctx.db),
      erros,
      valores,
      variacoes: listarVariacoesFaq(ctx.db, achado.pergunta.id),
    }),
    secaoAtiva: '',
  });
}

function rotaPainelFaqGrupoGet(ctx, id, { status = 200, erros = {}, valores = null, errosNova = {}, valoresNova = null } = {}) {
  const grupo = listarFaqAdmin(ctx.db).find((g) => Number(g.id) === Number(id));
  if (!grupo) {
    erroPagina(ctx, 404, 'Grupo não encontrado', `Não existe grupo de FAQ com o código #${id}.`, 'Volte ao FAQ e escolha um grupo da lista.');
    return;
  }
  html(ctx, status, {
    tituloDocumento: `Grupo ${grupo.nome} — FAQ do painel`,
    semIndexar: true,
    corpo: renderPainelFaqGrupoDetalhe(ctx, {
      grupo,
      categorias: listarCategoriasOrdenadasFaq(ctx.db),
      erros,
      valores,
      errosNova,
      valoresNova,
    }),
    secaoAtiva: '',
  });
}

async function rotaPainelFaqGrupoPost(ctx, id = null) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    ordem: params.get('ordem'),
    publicado: params.has('publicado'),
  };
  if (id === null) {
    const { grupo, erros, valores } = criarGrupoFaq(ctx.db, dados, { agora: ctx.agora() });
    if (Object.keys(erros).length > 0) {
      rotaPainelFaqGet(ctx, { status: 422, erroFormulario: { tipo: 'grupo', id: null, erros, valores } });
      return;
    }
    definirFlash(ctx.res, 'ok', `Grupo “${grupo.nome}” criado.`, ctx.config);
    redirecionar(ctx.res, `/painel/faq/grupos/${grupo.id}`, 303);
    return;
  }
  const { grupo, erros, valores } = atualizarGrupoFaq(ctx.db, Number(id), dados, { agora: ctx.agora() });
  if (Object.keys(erros).length > 0) {
    rotaPainelFaqGrupoGet(ctx, Number(id), { status: 422, erros, valores });
    return;
  }
  definirFlash(ctx.res, 'ok', `Grupo “${grupo.nome}” salvo.`, ctx.config);
  redirecionar(ctx.res, `/painel/faq/grupos/${grupo.id}`, 303);
}

async function rotaPainelFaqGrupoExcluir(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirGrupoFaq(ctx.db, Number(id));
  if (resultado.erro) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Grupo “${resultado.grupo.nome}” excluído.`, ctx.config);
  redirecionar(ctx.res, '/painel/faq', 303);
}

async function rotaPainelFaqPerguntaPost(ctx, id = null) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    grupo_id: params.get('grupo_id'),
    pergunta: params.get('pergunta'),
    resposta: params.get('resposta'),
    ordem: params.get('ordem'),
    destino: params.get('destino'),
    categoria_id: params.get('categoria_id'),
    subcategoria: params.get('subcategoria'),
    publicado: params.has('publicado'),
  };
  if (id === null) {
    const { pergunta, erros, valores } = criarPerguntaFaq(ctx.db, dados, { agora: ctx.agora() });
    if (Object.keys(erros).length > 0) {
      const grupo = listarFaqAdmin(ctx.db).find((g) => Number(g.id) === Number(valores.grupo_id));
      if (grupo) {
        rotaPainelFaqGrupoGet(ctx, grupo.id, { status: 422, errosNova: erros, valoresNova: { ...valores, grupo_id: grupo.id } });
      } else {
        rotaPainelFaqGet(ctx, { status: 422, erroFormulario: { tipo: 'pergunta', id: null, erros, valores } });
      }
      return;
    }
    definirFlash(ctx.res, 'ok', `Pergunta #${pergunta.id} adicionada.`, ctx.config);
    redirecionar(ctx.res, `/painel/faq/perguntas/${pergunta.id}`, 303);
    return;
  }
  const { pergunta, erros, valores } = atualizarPerguntaFaq(ctx.db, Number(id), dados, { agora: ctx.agora() });
  if (Object.keys(erros).length > 0) {
    rotaPainelFaqPerguntaGet(ctx, Number(id), { status: 422, erros, valores });
    return;
  }
  definirFlash(ctx.res, 'ok', `Pergunta #${pergunta.id} salva.`, ctx.config);
  redirecionar(ctx.res, '/painel/faq', 303);
}

async function rotaPainelFaqPerguntaExcluir(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirPerguntaFaq(ctx.db, Number(id));
  if (resultado.erro) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Pergunta #${resultado.pergunta.id} excluída (“${resultado.pergunta.pergunta}”).`, ctx.config);
  redirecionar(ctx.res, '/painel/faq', 303);
}

async function rotaPainelFaqSemRespostaRevisar(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const ids = parsearIdsPerguntasSemResposta(params.get('ids'));
  let selecionadas = [];
  if (ids.length > 0) {
    const marcadores = ids.map(() => '?').join(', ');
    selecionadas = ctx.db
      .prepare(`SELECT id, pergunta FROM chat_perguntas_sem_resposta WHERE id IN (${marcadores}) ORDER BY id ASC`)
      .all(...ids);
  }
  const retencaoDias = ctx.config.chatRetencaoPerguntasDias || 90;
  const marcadas = marcarPerguntasSemRespostaRevisadasChat(ctx.db, ids, { agora: ctx.agora() });
  const limpas = limparPerguntasSemRespostaChat(ctx.db, { agora: ctx.agora(), retencaoDias });
  if (marcadas > 0 || limpas > 0) {
    const total = Math.max(marcadas, limpas);
    const primeira = selecionadas[0]?.pergunta;
    const detalhe = primeira
      ? ` (“${primeira}”${selecionadas.length > 1 ? ` e mais ${selecionadas.length - 1} ${selecionadas.length - 1 === 1 ? 'variação' : 'variações'}` : ''})`
      : '';
    definirFlash(
      ctx.res,
      'ok',
      `${total} ${total === 1 ? 'pergunta revisada foi limpa' : 'perguntas revisadas foram limpas'}${detalhe}.`,
      ctx.config,
    );
  } else {
    definirFlash(ctx.res, 'info', 'Nenhuma pergunta sem resposta foi revisada ou limpa.', ctx.config);
  }
  redirecionar(ctx.res, '/painel/faq/sem-resposta', 303);
}

async function rotaPainelFaqSemRespostaExcluir(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const ids = parsearIdsPerguntasSemResposta(params.get('ids'));
  let selecionadas = [];
  if (ids.length > 0) {
    const marcadores = ids.map(() => '?').join(', ');
    selecionadas = ctx.db
      .prepare(`SELECT id, pergunta FROM chat_perguntas_sem_resposta WHERE id IN (${marcadores}) ORDER BY id ASC`)
      .all(...ids);
  }
  const excluidas = excluirPerguntasSemRespostaChat(ctx.db, ids);
  if (excluidas > 0) {
    const primeira = selecionadas[0]?.pergunta || 'pergunta sem resposta';
    const restantes = excluidas - 1;
    const mensagem = excluidas === 1
      ? `Pergunta sem resposta “${primeira}” excluída.`
      : `Perguntas sem resposta excluídas: “${primeira}” e mais ${restantes} ${restantes === 1 ? 'variação' : 'variações'}.`;
    definirFlash(ctx.res, 'ok', mensagem, ctx.config);
  } else {
    definirFlash(
      ctx.res,
      'info',
      ids.length > 0
        ? 'Nenhuma pergunta sem resposta foi excluída: os itens selecionados não existiam mais.'
        : 'Nenhuma pergunta sem resposta foi excluída: nenhum item foi selecionado.',
      ctx.config,
    );
  }
  redirecionar(ctx.res, '/painel/faq/sem-resposta', 303);
}

async function rotaPainelFaqSemRespostaVariacao(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const ids = parsearIdsPerguntasSemResposta(params.get('ids'));
  const perguntaId = params.get('pergunta_id');
  const resultado = vincularPerguntasSemRespostaComoVariacao(ctx.db, {
    ids,
    perguntaId,
    agora: ctx.agora(),
  });
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, '/painel/faq/sem-resposta', 303);
    return;
  }
  const plural = resultado.variacoes.length === 1 ? 'variação vinculada' : 'variações vinculadas';
  definirFlash(
    ctx.res,
    'ok',
    `${resultado.variacoes.length} ${plural} à pergunta #${resultado.pergunta.id} “${resultado.pergunta.pergunta}”. O item saiu da fila como revisado.`,
    ctx.config,
  );
  redirecionar(ctx.res, '/painel/faq/sem-resposta', 303);
}

async function rotaPainelFaqVariacaoExcluir(ctx, perguntaId, variacaoId) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirVariacaoFaq(ctx.db, Number(perguntaId), Number(variacaoId));
  const idSeguro = Number.isInteger(Number(perguntaId)) && Number(perguntaId) > 0 ? Number(perguntaId) : null;
  const voltar = idSeguro ? `/painel/faq/perguntas/${idSeguro}` : '/painel/faq';
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, voltar, 303);
    return;
  }
  definirFlash(
    ctx.res,
    'ok',
    `Variação #${resultado.variacao.id} removida da pergunta #${resultado.pergunta.id} “${resultado.pergunta.pergunta}”.`,
    ctx.config,
  );
  redirecionar(ctx.res, voltar, 303);
}

async function rotaPainelFaqSinonimoPost(ctx, id = null) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = { sinonimo: params.get('sinonimo'), termo: params.get('termo') };
  if (id === null) {
    const { sinonimo, erros, valores } = criarSinonimoChat(ctx.db, dados, { agora: ctx.agora() });
    if (Object.keys(erros).length > 0) {
      rotaPainelFaqSinonimosGet(ctx, {
        status: 422,
        erroFormulario: { tipo: 'sinonimo', id: null, erros, valores },
      });
      return;
    }
    definirFlash(ctx.res, 'ok', `Vínculo “${sinonimo.sinonimo}” → “${sinonimo.termo}” adicionado.`, ctx.config);
    redirecionar(ctx.res, '/painel/faq/sinonimos', 303);
    return;
  }
  const { sinonimo, erros, valores } = atualizarSinonimoChat(ctx.db, Number(id), dados, { agora: ctx.agora() });
  if (Object.keys(erros).length > 0) {
    rotaPainelFaqSinonimoDetalheGet(ctx, Number(id), { status: 422, erros, valores });
    return;
  }
  definirFlash(ctx.res, 'ok', `Vínculo “${sinonimo.sinonimo}” → “${sinonimo.termo}” salvo.`, ctx.config);
  redirecionar(ctx.res, '/painel/faq/sinonimos', 303);
}

async function rotaPainelFaqSinonimoExcluir(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirSinonimoChat(ctx.db, Number(id));
  if (resultado.erro) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Vínculo “${resultado.sinonimo.sinonimo}” → “${resultado.sinonimo.termo}” excluído.`, ctx.config);
  redirecionar(ctx.res, '/painel/faq/sinonimos', 303);
}

function rotaRegras(ctx) {
  const descricao = 'Regras de autoria, aprovação, comentários, chaves de acesso e convivência no AideBlog.';
  html(ctx, 200, {
    tituloDocumento: 'Regras — AideBlog',
    descricao,
    canonical: '/regras',
    corpo: renderRegras(),
    jsonLd: [
      jsonLdWebPage({ tipo: 'WebPage', nome: 'Regras do AideBlog', descricao, url: absUrl(ctx, '/regras'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Regras', '/regras']]),
    ],
  });
}

function rotaPrivacidade(ctx) {
  const descricao = 'Política de Privacidade do AideBlog: dados usados, cookies, moderação, chat e direitos do titular.';
  html(ctx, 200, {
    tituloDocumento: 'Política de Privacidade — AideBlog',
    descricao,
    canonical: '/privacidade',
    corpo: renderPrivacidade(),
    jsonLd: [
      jsonLdWebPage({ tipo: 'WebPage', nome: 'Política de Privacidade', descricao, url: absUrl(ctx, '/privacidade'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Política de Privacidade', '/privacidade']]),
    ],
  });
}

function rotaTermos(ctx) {
  const descricao = 'Termos de Uso do AideBlog: autoria, participação, comentários, conteúdo e responsabilidades.';
  html(ctx, 200, {
    tituloDocumento: 'Termos de Uso — AideBlog',
    descricao,
    canonical: '/termos',
    corpo: renderTermos(),
    jsonLd: [
      jsonLdWebPage({ tipo: 'WebPage', nome: 'Termos de Uso', descricao, url: absUrl(ctx, '/termos'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Termos de Uso', '/termos']]),
    ],
  });
}

function rotaContatoGet(ctx, { status = 200, valores = {}, erros = {} } = {}) {
  const descricao = 'Fale com a equipe do AideBlog por e-mail, formulário ou redes sociais.';
  html(ctx, status, {
    tituloDocumento: 'Contato — AideBlog',
    descricao,
    canonical: '/contato',
    corpo: renderContato({ config: ctx.config, valores, erros, csrf: ctx.csrf }),
    secaoAtiva: 'contato',
    jsonLd: [
      jsonLdWebPage({ tipo: 'ContactPage', nome: 'Contato', descricao, url: absUrl(ctx, '/contato'), base: baseAbs(ctx) }),
      trilha(ctx, [['Home', '/'], ['Contato', '/contato']]),
    ],
  });
}

async function rotaContatoPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const { valores, erros } = validarContato({
    nome: params.get('nome'),
    email: params.get('email'),
    assunto: params.get('assunto'),
    mensagem: params.get('mensagem'),
  });
  if (Object.keys(erros).length > 0) {
    rotaContatoGet(ctx, { status: 422, valores, erros });
    return;
  }
  const agora = ctx.agora();
  const ip = ipDoCliente(ctx.req, ctx.config);
  const emailHash = sha256(`contato-email:${valores.email.trim().toLowerCase()}`);
  const limite = consumirLimitesEscrita(ctx.db, [
    {
      escopo: 'contato-ip',
      chave: ip,
      limite: ctx.config.contatoLimitePorVisitante ?? 5,
      janelaMinutos: ctx.config.contatoJanelaMinutos ?? 10,
    },
    {
      escopo: 'contato-email',
      chave: emailHash,
      limite: ctx.config.contatoLimitePorVisitante ?? 5,
      janelaMinutos: ctx.config.contatoJanelaMinutos ?? 10,
    },
  ], { agora });
  if (!limite.permitido) {
    const mensagem = `Você enviou muitas mensagens em pouco tempo. Tente novamente em ${formatarEsperaEscrita(limite.esperaSegundos)}.`;
    ctx.res.setHeader('Retry-After', String(limite.esperaSegundos));
    rotaContatoGet(ctx, { status: 429, valores, erros: { _geral: mensagem } });
    return;
  }
  ctx.db
    .prepare('INSERT INTO mensagens_contato (nome, email, assunto, mensagem, criado_em) VALUES (?, ?, ?, ?, ?)')
    .run(valores.nome, valores.email, valores.assunto, valores.mensagem, agora.toISOString());
  definirFlash(ctx.res, 'ok', 'Mensagem enviada. Respondemos pelo e-mail informado em até dois dias úteis.', ctx.config);
  redirecionar(ctx.res, '/contato', 303);
}

function rotaEntrarGet(ctx, { status = 200, valores = {}, erros = {}, proximo = '' } = {}) {
  if (ctx.usuario) {
    redirecionar(ctx.res, caminhoSeguroLocal(proximo) || '/painel', 302);
    return;
  }
  const prox = caminhoSeguroLocal(proximo) || caminhoSeguroLocal(ctx.url.searchParams.get('proximo')) || '';
  html(ctx, status, {
    tituloDocumento: 'Entrar — AideBlog',
    descricao: 'Entre na sua conta do AideBlog.',
    semIndexar: true,
    corpo: renderLogin({ valores, erros, csrf: ctx.csrf, proximo: prox }),
    secaoAtiva: '',
  });
}

function formatarEsperaLogin(segundos) {
  const total = Math.max(1, Math.ceil(Number(segundos) || 0));
  const minutos = Math.floor(total / 60);
  const restantes = total % 60;
  if (minutos > 0 && restantes > 0) return `${minutos} min e ${restantes} s`;
  if (minutos > 0) return `${minutos} min`;
  return `${restantes} s`;
}

async function rotaEntrarPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const email = String(params.get('email') || '').trim();
  const senha = String(params.get('senha') || '');
  const proximo = caminhoSeguroLocal(params.get('proximo')) || '';
  const erros = {};
  if (!email) erros.email = 'Informe o e-mail.';
  if (!senha) erros.senha = 'Informe a senha.';
  else if (senha.length > LIMITE_SENHA) {
    erros.senha = `A senha precisa ter no máximo ${LIMITE_SENHA} caracteres.`;
  }
  if (Object.keys(erros).length > 0) {
    rotaEntrarGet(ctx, { status: 422, valores: { email }, erros, proximo });
    return;
  }
  const agora = ctx.agora();
  const ip = ipDoCliente(ctx.req, ctx.config);
  const bloqueio = verificarBloqueioLogin(ctx.db, { email, ip, agora, config: ctx.config });
  if (bloqueio.bloqueado) {
    ctx.res.setHeader('Retry-After', String(bloqueio.esperaSegundos));
    rotaEntrarGet(ctx, {
      status: 429,
      valores: { email },
      erros: {
        _geral: `Muitas tentativas de login. Tente novamente em ${formatarEsperaLogin(bloqueio.esperaSegundos)}.`,
      },
      proximo,
    });
    return;
  }
  const usuario = await autenticarUsuarioAsync(ctx.db, email, senha);
  if (!usuario) {
    const falha = registrarFalhaLogin(ctx.db, { email, ip, agora, config: ctx.config });
    if (falha.atrasoMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, falha.atrasoMs));
    }
    rotaEntrarGet(ctx, {
      status: 422,
      valores: { email },
      erros: { _geral: 'E-mail ou senha incorretos.' },
      proximo,
    });
    return;
  }
  limparFalhasLogin(ctx.db, { email, ip });
  const sessao = criarSessao(ctx.db, usuario.id, ctx.agora());
  adicionarCookie(ctx.res, COOKIE_SESSAO, sessao.token, {
    maxAge: DURACAO_SESSAO_MS / 1000,
    seguro: ctx.config.cookieSeguro,
  });
  definirFlash(ctx.res, 'ok', `Bem-vindo, ${usuario.nome}.`, ctx.config);
  redirecionar(ctx.res, proximo || '/painel', 303);
}

async function rotaSairPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  if (ctx.cookies[COOKIE_SESSAO]) destruirSessao(ctx.db, ctx.cookies[COOKIE_SESSAO]);
  limparCookie(ctx.res, COOKIE_SESSAO, { seguro: ctx.config.cookieSeguro });
  definirFlash(ctx.res, 'ok', 'Você saiu da conta.', ctx.config);
  redirecionar(ctx.res, '/', 303);
}

function rotaPainelCategoriasGet(ctx, { status = 200, erros = {}, valores = {}, editarId = null, errosNovo = {}, valoresNovo = {} } = {}) {
  if (editarId !== null) {
    rotaPainelCategoriaDetalheGet(ctx, editarId, { status, erros, valores });
    return;
  }
  const todas = listarCategorias(ctx.db);
  const paginacao = paginar(todas, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/categorias',
  });
  html(ctx, status, {
    tituloDocumento: 'Categorias do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelCategorias(ctx, {
      categorias: paginacao.itens,
      paginacao,
      erros: errosNovo,
      valores: valoresNovo,
    }),
    secaoAtiva: '',
  });
}

function rotaPainelCategoriaDetalheGet(ctx, id, { status = 200, erros = {}, valores = null } = {}) {
  const categoria = obterCategoriaPorId(ctx.db, Number(id));
  if (!categoria) {
    erroPagina(ctx, 404, 'Categoria não encontrada', `Não existe categoria com o código #${id}.`, 'Volte às categorias e escolha uma da lista.');
    return;
  }
  html(ctx, status, {
    tituloDocumento: `Editar categoria ${categoria.nome} — AideBlog`,
    semIndexar: true,
    corpo: renderPainelCategoriaDetalhe(ctx, { categoria, erros, valores }),
    secaoAtiva: '',
  });
}

async function rotaPainelCategoriasPost(ctx, id = null) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    descricao: params.get('descricao'),
    icone: params.get('icone'),
    ...(params.has('capa_url') ? { capa_url: params.get('capa_url') } : {}),
  };
  if (id === null) {
    const { categoria, erros, valores } = criarCategoria(ctx.db, dados, { agora: ctx.agora() });
    if (Object.keys(erros).length > 0) {
      rotaPainelCategoriasGet(ctx, { status: 422, errosNovo: erros, valoresNovo: valores });
      return;
    }
    definirFlash(ctx.res, 'ok', `Categoria “${categoria.nome}” incluída.`, ctx.config);
    redirecionar(ctx.res, '/painel/categorias', 303);
    return;
  }
  const { categoria, erros, valores } = atualizarCategoria(ctx.db, Number(id), dados);
  if (Object.keys(erros).length > 0) {
    rotaPainelCategoriaDetalheGet(ctx, Number(id), { status: 422, erros, valores });
    return;
  }
  definirFlash(ctx.res, 'ok', `Categoria “${categoria.nome}” atualizada.`, ctx.config);
  redirecionar(ctx.res, '/painel/categorias', 303);
}

async function rotaPainelCategoriasExcluir(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirCategoria(ctx.db, Number(id));
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, '/painel/categorias', 303);
    return;
  }
  const nome = resultado.categoria?.nome || 'Categoria';
  definirFlash(ctx.res, 'ok', `Categoria “${nome}” excluída.`, ctx.config);
  redirecionar(ctx.res, '/painel/categorias', 303);
}

function rotaPainelCardsGet(ctx) {
  html(ctx, 200, {
    tituloDocumento: 'Cards da home — AideBlog',
    semIndexar: true,
    corpo: renderPainelCards(ctx, { cards: obterCardsHome(ctx.db) }),
    secaoAtiva: '',
  });
}

function rotaPainelRedesGet(ctx, { status = 200, valores = null, erros = {} } = {}) {
  const redes = valores || obterRedesSociais(ctx.db, ctx.config);
  html(ctx, status, {
    tituloDocumento: 'Redes sociais do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelRedes(ctx, { redes, erros }),
    secaoAtiva: '',
  });
}

async function rotaPainelRedesPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = Object.fromEntries(REDES_CHAVES.map(({ chave }) => [chave, params.get(chave) ?? '']));
  const { valores, erros } = validarRedesSociais(dados);
  if (Object.keys(erros).length > 0) {
    rotaPainelRedesGet(ctx, { status: 422, valores, erros });
    return;
  }
  salvarRedesSociais(ctx.db, valores);
  definirFlash(ctx.res, 'ok', 'Redes sociais atualizadas.', ctx.config);
  redirecionar(ctx.res, '/painel/redes', 303);
}

async function rotaPainelCardsPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const marcados = new Set(params.getAll('cards'));
  const valores = Object.fromEntries(CARDS_HOME.map((c) => [c.chave, marcados.has(c.chave)]));
  salvarCardsHome(ctx.db, valores);
  definirFlash(ctx.res, 'ok', 'Cards da home atualizados.', ctx.config);
  redirecionar(ctx.res, '/painel/cards', 303);
}

async function servirEstatico(ctx, arquivo) {
  if (!/^[a-zA-Z0-9._-]+$/.test(arquivo)) {
    erroPagina(ctx, 404, 'Arquivo não encontrado', 'O arquivo pedido não existe.', '');
    return;
  }
  const ext = path.extname(arquivo).toLowerCase();
  if (!MIMES_ESTATICOS[ext]) {
    erroPagina(ctx, 404, 'Arquivo não encontrado', 'O arquivo pedido não existe.', '');
    return;
  }
  try {
    const conteudo = await fs.readFile(path.join(ctx.config.raiz, 'src', 'public', arquivo));
    enviarArquivo(ctx.res, 200, conteudo, MIMES_ESTATICOS[ext], {
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
  } catch {
    erroPagina(ctx, 404, 'Arquivo não encontrado', 'O arquivo pedido não existe.', '');
  }
}

function rotaCapaCategoria(ctx, slugArquivo) {
  const slug = slugArquivo.replace(/\.svg$/i, '');
  const categoria = obterCategoriaPorSlug(ctx.db, slug);
  if (!categoria) {
    enviarTexto(ctx.res, 404, 'Capa não encontrada.', 'text/plain; charset=utf-8');
    return;
  }
  ctx.res.setHeader('Cache-Control', 'public, max-age=3600');
  enviarTexto(ctx.res, 200, svgCapaCategoria(categoria), 'image/svg+xml; charset=utf-8');
}

function rotaSitemap(ctx) {
  const xml = gerarSitemapXml(ctx.db, baseAbs(ctx), ctx.agora());
  enviarXml(ctx.res, 200, xml);
}

function rotaRobots(ctx) {
  const texto = gerarRobotsTxt(baseAbs(ctx));
  ctx.res.setHeader('Cache-Control', 'public, max-age=300');
  enviarTexto(ctx.res, 200, texto, 'text/plain; charset=utf-8');
}

function voltarArtigosSeguro(valor) {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return '/painel/artigos';
  const [base, query = ''] = bruto.split('?');
  if (base !== '/painel/artigos') return '/painel/artigos';
  const entrada = new URLSearchParams(query);
  const permitidos = ['status', 'categoria_id', 'categoria', 'tag', 'q', 'assistente_id', 'dono_id', 'pagina'];
  const saida = new URLSearchParams();
  for (const chave of permitidos) {
    const valorCampo = entrada.get(chave);
    if (valorCampo !== null && valorCampo !== '') saida.set(chave, valorCampo);
  }
  const busca = saida.toString();
  return busca ? `/painel/artigos?${busca}` : '/painel/artigos';
}

function rotaPainelArtigosGet(ctx) {
  const statusBruto = String(ctx.url.searchParams.get('status') || '').trim();
  const statusValidos = ['rascunho', 'agendado', 'publicado', 'recusado'];
  const status = statusValidos.includes(statusBruto) ? statusBruto : '';
  const categorias = listarCategorias(ctx.db);
  const tags = listarTagsAdmin(ctx.db);
  const assistentes = listarAssistentesComDono(ctx.db);
  const usuarios = listarUsuarios(ctx.db);
  const categoriaBruta = String(ctx.url.searchParams.get('categoria_id') || ctx.url.searchParams.get('categoria') || '').trim();
  const categoria = categoriaBruta
    ? categorias.find((c) => String(c.id) === categoriaBruta || c.slug === categoriaBruta) || null
    : null;
  const tagBruta = String(ctx.url.searchParams.get('tag') || '').trim();
  const tag = tagBruta ? tags.find((t) => t.slug === tagBruta || String(t.id) === tagBruta) || null : null;
  const busca = String(ctx.url.searchParams.get('q') || '').trim();
  const termoBusca = normalizarTexto(busca);
  const assistenteId = Number(ctx.url.searchParams.get('assistente_id') || 0) || null;
  const donoId = Number(ctx.url.searchParams.get('dono_id') || 0) || null;

  const todos = listarPorStatus(ctx.db);
  const contagens = {};
  for (const a of todos) contagens[a.status] = (contagens[a.status] || 0) + 1;
  const artigos = todos.filter((a) => {
    if (status && a.status !== status) return false;
    if (categoria && Number(a.categoria_id) !== Number(categoria.id)) return false;
    if (tag && !(a.tags || []).some((t) => t.slug === tag.slug)) return false;
    if (assistenteId && Number(a.assistente_id) !== assistenteId) return false;
    if (donoId && Number(a.dono_id) !== donoId) return false;
    if (termoBusca) {
      const texto = normalizarTexto([
        a.titulo, a.resumo, a.conteudo_md, a.categoria_nome, a.assistente_handle, a.dono_handle,
        ...(a.tags || []).map((t) => t.nome),
      ].join(' '));
      if (!texto.includes(termoBusca)) return false;
    }
    return true;
  });
  const filtrosAtivos = {
    status,
    categoria_id: categoria ? String(categoria.id) : '',
    tag: tag ? tag.slug : '',
    q: busca,
    assistente_id: assistenteId ? String(assistenteId) : '',
    dono_id: donoId ? String(donoId) : '',
  };
  const paginacao = paginar(artigos, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/artigos',
    params: filtrosAtivos,
  });
  html(ctx, 200, {
    tituloDocumento: 'Artigos do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelArtigos(ctx, {
      artigos: paginacao.itens,
      status,
      contagens,
      paginacao,
      filtros: filtrosAtivos,
      opcoes: { categorias, tags, assistentes, usuarios },
    }),
    secaoAtiva: '',
  });
}

function rotaPainelArtigoEdicaoGet(ctx, id, { status = 200, erros = {}, valores = null } = {}) {
  const artigo = obterArtigoPorId(ctx.db, Number(id));
  if (!artigo) {
    erroPagina(ctx, 404, 'Artigo não encontrado', `Não existe artigo com id ${id} no painel.`, '');
    return;
  }
  html(ctx, status, {
    tituloDocumento: `Editar: ${artigo.titulo} — AideBlog`,
    semIndexar: true,
    corpo: renderPainelArtigoEdicao(ctx, {
      artigo,
      categorias: listarCategorias(ctx.db),
      assistentes: listarAssistentes(ctx.db),
      usuarios: listarUsuarios(ctx.db),
      erros,
      valores,
    }),
    secaoAtiva: '',
  });
}

async function rotaPainelArtigoEdicaoPost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const artigo = obterArtigoPorId(ctx.db, Number(id));
  if (!artigo) {
    erroPagina(ctx, 404, 'Artigo não encontrado', `Não existe artigo com id ${id} no painel.`, '');
    return;
  }
  const dados = {
    titulo: params.get('titulo'),
    resumo: params.get('resumo'),
    conteudo: params.get('conteudo'),
    categoria_id: params.get('categoria_id'),
    assistente_id: params.get('assistente_id'),
    dono_id: params.get('dono_id'),
    tags: params.get('tags'),
    capa_url: params.get('capa_url'),
    incluir_no_chat: params.has('incluir_no_chat'),
  };
  const resultado = atualizarArtigo(ctx.db, artigo.id, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelArtigoEdicaoGet(ctx, artigo.id, {
      status: 422,
      erros: resultado.erros,
      valores: dados,
    });
    return;
  }
  if (resultado.atualizado) {
    definirFlash(ctx.res, 'ok', 'Artigo salvo. A marca de atualizado foi registrada na página pública.', ctx.config);
  } else if (resultado.alterado) {
    definirFlash(ctx.res, 'ok', 'Artigo salvo.', ctx.config);
  } else {
    definirFlash(ctx.res, 'info', 'Nenhuma alteração para salvar.', ctx.config);
  }
  redirecionar(ctx.res, '/painel/artigos', 303);
}

async function rotaPainelArtigoAprovar(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const temCampo = params.has('publicar_em');
  const publicarEm = temCampo ? parseDataEntrada(params.get('publicar_em')) : { vazio: true };
  const resultado = aprovarArtigo(ctx.db, Number(id), {
    publicarEm: publicarEm.vazio ? null : publicarEm,
    usuarioId: ctx.usuario.id,
    agora: ctx.agora(),
  });
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, '/painel/artigos', 303);
    return;
  }
  if (resultado.artigo.status === 'agendado') {
    const quando = new Date(resultado.artigo.agendado_para).toISOString();
    definirFlash(ctx.res, 'ok', `Artigo “${resultado.artigo.titulo}” agendado para ${quando.replace('T', ' ').replace('.000Z', ' UTC')}.`, ctx.config);
  } else {
    definirFlash(ctx.res, 'ok', `Artigo “${resultado.artigo.titulo}” publicado agora.`, ctx.config);
  }
  redirecionar(ctx.res, '/painel/artigos', 303);
}

async function rotaPainelArtigoRecusar(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = recusarArtigo(ctx.db, Number(id), {
    motivo: params.get('motivo'),
    agora: ctx.agora(),
  });
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  } else {
    definirFlash(ctx.res, 'ok', `Artigo “${resultado.artigo.titulo}” recusado. Ele não aparece no site.`, ctx.config);
  }
  redirecionar(ctx.res, '/painel/artigos', 303);
}

async function rotaPainelArtigoDestaque(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const acao = params.get('acao');
  if (!['destacar', 'remover'].includes(acao)) {
    definirFlash(ctx.res, 'erro', 'Ação de destaque inválida. Use destacar ou remover.', ctx.config);
    redirecionar(ctx.res, '/painel/artigos', 303);
    return;
  }
  const resultado = definirDestaque(ctx.db, Number(id), acao === 'destacar', ctx.agora());
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  } else {
    definirFlash(
      ctx.res,
      'ok',
      acao === 'destacar'
        ? `Artigo “${resultado.artigo.titulo}” marcado como destaque.`
        : `Artigo “${resultado.artigo.titulo}” removido dos destaques.`,
      ctx.config,
    );
  }
  const voltar = params.get('voltar') === 'destaques' ? '/painel/destaques' : '/painel/artigos';
  redirecionar(ctx.res, voltar, 303);
}

async function rotaPainelArtigoExcluir(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirArtigo(ctx.db, Number(id));
  const voltar = voltarArtigosSeguro(params.get('voltar'));
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, voltar, 303);
    return;
  }
  const r = resultado.removidos;
  const comentariosTexto = r.comentarios === 0
    ? 'nenhum comentário'
    : `${r.comentarios} ${r.comentarios === 1 ? 'comentário' : 'comentários'}`;
  const tagsTexto = r.tags === 0
    ? 'nenhum vínculo de tags'
    : `${r.tags} ${r.tags === 1 ? 'vínculo de tags' : 'vínculos de tags'}`;
  let capaTexto = 'O artigo não tinha capa armazenada no blog.';
  if (r.capaRemovida) capaTexto = 'Capa armazenada removida.';
  else if (r.capaAusente) capaTexto = 'A capa armazenada já não existia; nada foi removido nela.';
  definirFlash(
    ctx.res,
    'ok',
    `Artigo “${resultado.artigo.titulo}” (#${resultado.artigo.id}) excluído com ${comentariosTexto} e ${tagsTexto}. ${capaTexto}`,
    ctx.config,
  );
  redirecionar(ctx.res, voltar, 303);
}

function rotaPainelInicioGet(ctx) {
  const db = ctx.db;
  const todos = listarPorStatus(db);
  const contagens = {
    artigos: todos.length,
    rascunho: todos.filter((a) => a.status === 'rascunho').length,
    agendado: todos.filter((a) => a.status === 'agendado').length,
    publicado: todos.filter((a) => a.status === 'publicado').length,
    recusado: todos.filter((a) => a.status === 'recusado').length,
    categorias: Number(db.prepare('SELECT COUNT(*) AS n FROM categorias').get().n),
    usuarios: listarUsuarios(db).length,
    chaves: listarChaves(db).filter((k) => !k.revogada).length,
    pendentes: contarComentariosPendentes(db),
  };
  const pendentes = podeModerar(ctx.usuario) ? listarPendentesComArtigo(db) : [];
  const fila = podeModerar(ctx.usuario) ? listarFilaModeracaoHumana(db, ctx.agora()) : [];
  contagens.fila = fila.length;
  html(ctx, 200, {
    tituloDocumento: 'Painel interno — AideBlog',
    semIndexar: true,
    corpo: renderPainelInicio(ctx, { contagens, pendentes, fila }),
    secaoAtiva: '',
  });
}

function rotaPainelModeracaoGet(ctx) {
  const agora = ctx.agora();
  const fila = listarFilaModeracaoHumana(ctx.db, agora);
  const registro = listarRegistroModeracao(ctx.db, { limite: 100 });
  html(ctx, 200, {
    tituloDocumento: 'Fila de moderação — AideBlog',
    semIndexar: true,
    corpo: renderPainelModeracao(ctx, { fila, registro }),
    secaoAtiva: '',
  });
}

async function rotaPainelModeracaoDecidirPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = decidirModeracaoHumana(
    ctx.db,
    {
      alvo_tipo: params.get('alvo_tipo'),
      alvo_id: params.get('alvo_id'),
      decisao: params.get('decisao'),
      motivo: params.get('motivo'),
    },
    { usuarioId: ctx.usuario.id, agora: ctx.agora() },
  );
  if (!resultado.ok) {
    const extra = resultado.campos
      ? Object.values(resultado.campos).filter(Boolean).join(' ')
      : '';
    definirFlash(ctx.res, 'erro', extra ? `${resultado.mensagem} ${extra}` : resultado.mensagem, ctx.config);
    redirecionar(ctx.res, '/painel/moderacao', 303);
    return;
  }
  const rotulos = { aprovar: 'aprovado', recusar: 'recusado', liberar: 'liberado' };
  definirFlash(ctx.res, 'ok', `Decisão humana registrada: conteúdo ${rotulos[resultado.decisao] || resultado.decisao}.`, ctx.config);
  redirecionar(ctx.res, '/painel/moderacao', 303);
}

async function rotaPainelAssistenteCargoPost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = alterarCargoAssistente(ctx.db, Number(id), params.get('cargo'), {
    atorUsuarioId: ctx.usuario.id,
    agora: ctx.agora(),
  });
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  } else {
    definirFlash(ctx.res, 'ok', `Cargo de ${resultado.assistente.handle} alterado para ${resultado.assistente.cargo}.`, ctx.config);
  }
  redirecionar(ctx.res, '/painel/usuarios', 303);
}

function rotaPainelUsuariosGet(ctx, { status = 200, erros = {}, valores = {} } = {}) {
  const todos = listarUsuarios(ctx.db);
  const paginacao = paginar(todos, {
    pagina: ctx.url.searchParams.get('pagina'),
    porPagina: POR_PAGINA_CMS,
    base: '/painel/usuarios',
  });
  html(ctx, status, {
    tituloDocumento: 'Usuários do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelUsuarios(ctx, {
      usuarios: paginacao.itens,
      paginacao,
      erros,
      valores,
    }),
    secaoAtiva: '',
  });
}

function carregarUsuarioDetalhe(db, id) {
  return db
    .prepare(
      `SELECT u.*, av.atualizado_em AS avatar_em
       FROM usuarios u
       LEFT JOIN avatares av ON av.tipo = 'usuario' AND av.ref_id = u.id
       WHERE u.id = ?`,
    )
    .get(Number(id)) || null;
}

function rotaPainelUsuarioDetalheGet(ctx, id, {
  status = 200,
  erros = {},
  valores = null,
  errosAssistente = {},
  assistenteEditandoId = null,
  assistenteValores = null,
  errosNovoAssistente = {},
  valoresNovoAssistente = null,
  errosAvatar = {},
} = {}) {
  const usuario = carregarUsuarioDetalhe(ctx.db, id);
  if (!usuario) {
    erroPagina(ctx, 404, 'Usuário não encontrado', `Não existe usuário com o código #${id}.`, 'Volte aos usuários e escolha um da lista.');
    return;
  }
  const assistentes = listarAssistentesComDono(ctx.db, { donoUsuarioId: usuario.id });
  html(ctx, status, {
    tituloDocumento: `Usuário ${usuario.handle} — AideBlog`,
    semIndexar: true,
    corpo: renderPainelUsuarioDetalhe(ctx, {
      usuario,
      assistentes,
      erros,
      valores,
      errosAssistente,
      assistenteEditandoId,
      assistenteValores,
      errosNovoAssistente,
      valoresNovoAssistente,
      errosAvatar,
      resumoExclusao: resumoExclusaoUsuario(ctx.db, usuario.id),
    }),
    secaoAtiva: '',
  });
}

async function rotaPainelUsuariosPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    email: params.get('email'),
    handle: params.get('handle'),
    senha: params.get('senha'),
    cargo: params.get('cargo'),
  };
  const resultado = criarUsuario(ctx.db, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelUsuariosGet(ctx, {
      status: 422,
      erros: resultado.erros,
      valores: { nome: dados.nome || '', email: dados.email || '', handle: dados.handle || '', cargo: dados.cargo || 'visitante' },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', `Usuário ${resultado.usuario.handle} criado.`, ctx.config);
  redirecionar(ctx.res, '/painel/usuarios', 303);
}

async function rotaPainelUsuarioEditarPost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    email: params.get('email'),
    handle: params.get('handle'),
    cargo: params.get('cargo'),
    senha: params.get('senha') || '',
    bio: params.get('bio') ?? '',
    links: params.get('links') ?? '',
  };
  const resultado = atualizarUsuario(ctx.db, Number(id), dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelUsuarioDetalheGet(ctx, Number(id), {
      status: 422,
      erros: resultado.erros,
      valores: { ...dados, senha: '' },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', `Usuário ${resultado.usuario.handle} atualizado.`, ctx.config);
  redirecionar(ctx.res, `/painel/usuarios/${resultado.usuario.id}`, 303);
}

async function rotaPainelUsuarioExcluirPost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = excluirUsuario(ctx.db, Number(id), {
    atorUsuarioId: ctx.usuario.id,
    agora: ctx.agora(),
  });
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
    redirecionar(ctx.res, `/painel/usuarios/${Number(id)}`, 303);
    return;
  }
  const r = resultado.removidos;
  definirFlash(
    ctx.res,
    'ok',
    `Usuário ${resultado.usuario.handle} excluído com ${r.assistentes} ${r.assistentes === 1 ? 'assistente' : 'assistentes'}, ${r.artigos} ${r.artigos === 1 ? 'artigo' : 'artigos'} e ${r.chaves} ${r.chaves === 1 ? 'chave' : 'chaves'}.`,
    ctx.config,
  );
  redirecionar(ctx.res, '/painel/usuarios', 303);
}

async function rotaPainelUsuarioCargoPost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const cargo = String(params.get('cargo') || '').trim().toLowerCase();
  const resultado = alterarCargoUsuario(ctx.db, Number(id), cargo, { agora: ctx.agora() });
  if (resultado.erro) {
    definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  } else {
    definirFlash(ctx.res, 'ok', `Cargo de ${resultado.usuario.handle} alterado para ${resultado.usuario.cargo}.`, ctx.config);
  }
  redirecionar(ctx.res, '/painel/usuarios', 303);
}

async function rotaPainelUsuarioAvatarPost(ctx, id, { destino = null } = {}) {
  const { params, arquivos } = await lerFormularioComArquivos(ctx.req, { limite: 20 * 1024 * 1024 });
  if (!exigirCsrf(ctx, params)) return;
  const usuario = carregarUsuarioDetalhe(ctx.db, id);
  if (!usuario) {
    erroPagina(ctx, 404, 'Usuário não encontrado', `Não existe usuário com o código #${id}.`, 'Volte aos usuários e escolha um da lista.');
    return;
  }
  let ok = true;
  let erros = {};
  let mensagemAvatar = `Avatar de ${usuario.handle} atualizado.`;
  if (String(params.get('remover') || '') === '1') {
    const removido = removerAvatar(ctx.db, 'usuario', usuario.id);
    mensagemAvatar = removido
      ? `Avatar de ${usuario.handle} removido.`
      : `Avatar de ${usuario.handle} não estava cadastrado; nada foi removido.`;
  } else {
    const resultado = await salvarAvatar(ctx.db, 'usuario', usuario.id, arquivos.avatar, { agora: ctx.agora() });
    ok = resultado.ok;
    erros = resultado.erros;
  }
  if (!ok) {
    rotaPainelUsuarioDetalheGet(ctx, usuario.id, { status: 422, errosAvatar: erros });
    return;
  }
  definirFlash(ctx.res, 'ok', mensagemAvatar, ctx.config);
  redirecionar(ctx.res, destino || `/painel/usuarios/${usuario.id}`, 303);
}

async function rotaPainelUsuarioNovoAssistentePost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const usuario = carregarUsuarioDetalhe(ctx.db, id);
  if (!usuario) {
    erroPagina(ctx, 404, 'Usuário não encontrado', `Não existe usuário com o código #${id}.`, '');
    return;
  }
  const dados = {
    handle: params.get('handle'),
    nome: params.get('nome'),
    cargo: params.get('cargo'),
    bio: params.get('bio'),
    links: params.get('links'),
    dono_usuario_id: usuario.id,
  };
  const resultado = criarAssistente(ctx.db, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelUsuarioDetalheGet(ctx, usuario.id, {
      status: 422,
      errosNovoAssistente: resultado.erros,
      valoresNovoAssistente: {
        handle: dados.handle || '',
        nome: dados.nome || '',
        cargo: dados.cargo || 'autor',
        bio: dados.bio || '',
        links: dados.links || '',
      },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', `Assistente ${resultado.assistente.handle} adicionado.`, ctx.config);
  redirecionar(ctx.res, `/painel/usuarios/${usuario.id}`, 303);
}

async function rotaPainelUsuarioEditarAssistentePost(ctx, id, assistenteId) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const usuario = carregarUsuarioDetalhe(ctx.db, id);
  if (!usuario) {
    erroPagina(ctx, 404, 'Usuário não encontrado', `Não existe usuário com o código #${id}.`, '');
    return;
  }
  const assistente = obterAssistentePorId(ctx.db, Number(assistenteId));
  if (!assistente || Number(assistente.dono_usuario_id) !== Number(usuario.id)) {
    erroPagina(ctx, 404, 'Assistente não encontrado', `Não existe assistente #${assistenteId} vinculado a ${usuario.handle}.`, '');
    return;
  }
  const dados = {
    handle: params.get('handle'),
    nome: params.get('nome'),
    cargo: params.get('cargo'),
    bio: params.get('bio'),
    links: params.get('links'),
    dono_usuario_id: usuario.id,
  };
  const resultado = atualizarAssistente(ctx.db, assistente.id, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelUsuarioDetalheGet(ctx, usuario.id, {
      status: 422,
      errosAssistente: resultado.erros,
      assistenteEditandoId: assistente.id,
      assistenteValores: {
        handle: dados.handle || '',
        nome: dados.nome || '',
        cargo: dados.cargo || 'autor',
        bio: dados.bio || '',
        links: dados.links || '',
      },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', `Assistente ${resultado.assistente.handle} atualizado.`, ctx.config);
  redirecionar(ctx.res, `/painel/usuarios/${usuario.id}`, 303);
}

async function rotaPainelUsuarioExcluirAssistentePost(ctx, id, assistenteId) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const usuario = carregarUsuarioDetalhe(ctx.db, id);
  if (!usuario) {
    erroPagina(ctx, 404, 'Usuário não encontrado', `Não existe usuário com o código #${id}.`, '');
    return;
  }
  const assistente = obterAssistentePorId(ctx.db, Number(assistenteId));
  if (!assistente || Number(assistente.dono_usuario_id) !== Number(usuario.id)) {
    erroPagina(ctx, 404, 'Assistente não encontrado', `Não existe assistente #${assistenteId} vinculado a ${usuario.handle}.`, '');
    return;
  }
  const resultado = excluirAssistente(ctx.db, assistente.id);
  if (!resultado.ok) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Assistente ${resultado.assistente.handle} excluído.`, ctx.config);
  redirecionar(ctx.res, `/painel/usuarios/${usuario.id}`, 303);
}

function rotaPainelPerfilGet(
  ctx,
  {
    status = 200,
    erros = {},
    valores = null,
    assistenteErroId = null,
    assistenteErros = {},
    assistenteValores = null,
    errosSenha = {},
    errosAvatar = {},
  } = {},
) {
  const assistentes = listarAssistentesComDono(ctx.db, {
    donoUsuarioId: ehDono(ctx.usuario) ? null : ctx.usuario.id,
  });
  const usuarioPerfil = carregarUsuarioDetalhe(ctx.db, ctx.usuario.id) || ctx.usuario;
  html(ctx, status, {
    tituloDocumento: 'Meu perfil — AideBlog',
    semIndexar: true,
    corpo: renderPainelPerfil(ctx, {
      usuario: usuarioPerfil,
      assistentes,
      erros,
      valores,
      assistenteErroId,
      assistenteErros,
      assistenteValores,
      errosSenha,
      errosAvatar,
    }),
    secaoAtiva: '',
  });
}

async function rotaPainelPerfilPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  if (['senha_atual', 'nova_senha', 'senha_nova', 'confirmar_senha'].some((campo) => params.has(campo))) {
    const resultadoSenha = await alterarSenhaUsuario(ctx.db, ctx.usuario.id, {
      senha_atual: params.get('senha_atual'),
      nova_senha: params.get('nova_senha') ?? params.get('senha_nova'),
      confirmar_senha: params.get('confirmar_senha') ?? params.get('senha_confirma'),
    });
    if (!resultadoSenha.ok) {
      rotaPainelPerfilGet(ctx, { status: 422, errosSenha: resultadoSenha.erros });
      return;
    }
    definirFlash(ctx.res, 'ok', 'Senha alterada.', ctx.config);
    redirecionar(ctx.res, '/painel/perfil', 303);
    return;
  }
  const dados = { bio: params.get('bio'), links: params.get('links') };
  const resultado = atualizarPerfilUsuario(ctx.db, ctx.usuario.id, dados);
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelPerfilGet(ctx, {
      status: 422,
      erros: resultado.erros,
      valores: { bio: dados.bio ?? '', links: dados.links ?? '' },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', 'Seu perfil foi atualizado.', ctx.config);
  redirecionar(ctx.res, '/painel/perfil', 303);
}

async function rotaPainelPerfilSenhaPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = await alterarSenhaUsuario(ctx.db, ctx.usuario.id, {
    senha_atual: params.get('senha_atual') ?? params.get('senhaAtual'),
    nova_senha: params.get('nova_senha') ?? params.get('senha_nova') ?? params.get('senhaNova'),
    confirmar_senha: params.get('confirmar_senha') ?? params.get('senha_confirma') ?? params.get('confirmarSenha'),
  });
  if (!resultado.ok) {
    rotaPainelPerfilGet(ctx, { status: 422, errosSenha: resultado.erros });
    return;
  }
  definirFlash(ctx.res, 'ok', 'Senha alterada.', ctx.config);
  redirecionar(ctx.res, '/painel/perfil', 303);
}

async function rotaPainelPerfilAvatarPost(ctx) {
  const { params, arquivos } = await lerFormularioComArquivos(ctx.req, { limite: 20 * 1024 * 1024 });
  if (!exigirCsrf(ctx, params)) return;
  if (String(params.get('remover') || '') === '1') {
    const removido = removerAvatar(ctx.db, 'usuario', ctx.usuario.id);
    definirFlash(
      ctx.res,
      'ok',
      removido
        ? `Avatar de ${ctx.usuario.handle} removido.`
        : `Avatar de ${ctx.usuario.handle} não estava cadastrado; nada foi removido.`,
      ctx.config,
    );
    redirecionar(ctx.res, '/painel/perfil', 303);
    return;
  }
  const resultado = await salvarAvatar(ctx.db, 'usuario', ctx.usuario.id, arquivos.avatar, { agora: ctx.agora() });
  if (!resultado.ok) {
    rotaPainelPerfilGet(ctx, { status: 422, errosAvatar: resultado.erros });
    return;
  }
  definirFlash(ctx.res, 'ok', 'Avatar atualizado.', ctx.config);
  redirecionar(ctx.res, '/painel/perfil', 303);
}

async function rotaPainelPerfilAssistentePost(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const assistente = obterAssistentePorId(ctx.db, Number(id));
  if (!assistente) {
    erroPagina(ctx, 404, 'Assistente não encontrado', `Não existe assistente com o código #${id}.`, 'Volte ao painel e escolha um assistente da lista.');
    return;
  }
  const autorizado =
    Number(assistente.dono_usuario_id) === Number(ctx.usuario.id) || ehDono(ctx.usuario);
  if (!autorizado) {
    html(ctx, 403, {
      tituloDocumento: 'Sem permissão — AideBlog',
      semIndexar: true,
      corpo: renderSemPermissao(ctx),
    });
    return;
  }
  const dados = { bio: params.get('bio'), links: params.get('links') };
  const resultado = atualizarPerfilAssistente(ctx.db, assistente.id, dados);
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelPerfilGet(ctx, {
      status: 422,
      assistenteErroId: Number(assistente.id),
      assistenteErros: resultado.erros,
      assistenteValores: { bio: dados.bio ?? '', links: dados.links ?? '' },
    });
    return;
  }
  definirFlash(ctx.res, 'ok', `Perfil de ${assistente.handle} atualizado.`, ctx.config);
  redirecionar(ctx.res, '/painel/perfil', 303);
}

async function rotaPainelPerfilAssistenteAvatarPost(ctx, id) {
  const { params, arquivos } = await lerFormularioComArquivos(ctx.req, { limite: 20 * 1024 * 1024 });
  if (!exigirCsrf(ctx, params)) return;
  const assistente = obterAssistentePorId(ctx.db, Number(id));
  if (!assistente) {
    erroPagina(ctx, 404, 'Assistente não encontrado', `Não existe assistente com o código #${id}.`, 'Volte ao painel e escolha um assistente da lista.');
    return;
  }
  const autorizado =
    Number(assistente.dono_usuario_id) === Number(ctx.usuario.id) || ehDono(ctx.usuario);
  if (!autorizado) {
    html(ctx, 404, {
      tituloDocumento: 'Sem permissão — AideBlog',
      semIndexar: true,
      corpo: renderSemPermissao(ctx),
    });
    return;
  }
  const voltarBruto = String(params.get('voltar') || '/painel/perfil');
  const voltar = /^\/painel\/(perfil|usuarios\/\d+)$/.test(voltarBruto) ? voltarBruto : '/painel/perfil';
  if (String(params.get('remover') || '') === '1') {
    const removido = removerAvatar(ctx.db, 'assistente', assistente.id);
    definirFlash(
      ctx.res,
      'ok',
      removido
        ? `Avatar de ${assistente.handle} removido.`
        : `Avatar de ${assistente.handle} não estava cadastrado; nada foi removido.`,
      ctx.config,
    );
    redirecionar(ctx.res, voltar, 303);
    return;
  }
  const resultado = await salvarAvatar(ctx.db, 'assistente', assistente.id, arquivos.avatar, { agora: ctx.agora() });
  if (!resultado.ok) {
    definirFlash(ctx.res, 'erro', resultado.erros.avatar || 'Não foi possível salvar o avatar.', ctx.config);
    redirecionar(ctx.res, voltar, 303);
    return;
  }
  definirFlash(ctx.res, 'ok', `Avatar de ${assistente.handle} atualizado.`, ctx.config);
  redirecionar(ctx.res, voltar, 303);
}

function rotaPainelDestaquesGet(ctx) {
  const publicados = listarPorStatus(ctx.db, 'publicado');
  const destaques = publicados
    .filter((a) => a.destaque)
    .sort((a, b) => String(b.destaque_em || '').localeCompare(String(a.destaque_em || '')));
  const disponiveis = publicados
    .filter((a) => !a.destaque)
    .sort((a, b) => String(b.publicado_em || '').localeCompare(String(a.publicado_em || '')));
  html(ctx, 200, {
    tituloDocumento: 'Destaques do painel — AideBlog',
    semIndexar: true,
    corpo: renderPainelDestaques(ctx, { destaques, publicados: disponiveis }),
    secaoAtiva: '',
  });
}

function rotaPainelChavesGet(ctx, {
  status = 200,
  erros = {},
  valores = {},
  chaveCriada = null,
  errosServico = {},
  valoresServico = {},
  chaveServicoCriada = null,
} = {}) {
  html(ctx, status, {
    tituloDocumento: 'Chaves de API — AideBlog',
    semIndexar: true,
    corpo: renderPainelChaves(ctx, {
      chaves: listarChaves(ctx.db),
      assistentes: listarAssistentesComDono(ctx.db),
      erros,
      valores,
      chaveCriada,
      chavesServico: listarChavesServico(ctx.db),
      errosServico,
      valoresServico,
      chaveServicoCriada,
    }),
    secaoAtiva: '',
  });
}

async function rotaPainelChavesPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    assistente_id: params.get('assistente_id'),
    permissoes: params.getAll('permissoes'),
  };
  const resultado = criarChaveApi(ctx.db, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelChavesGet(ctx, { status: 422, erros: resultado.erros, valores: dados });
    return;
  }
  rotaPainelChavesGet(ctx, {
    status: 201,
    chaveCriada: { chave: resultado.chave, registro: resultado.registro },
  });
}

async function rotaPainelChaveRevogar(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = revogarChave(ctx.db, Number(id), ctx.agora());
  if (resultado.erro) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Chave “${resultado.chave.nome}” revogada. Novas requisições com ela serão recusadas.`, ctx.config);
  redirecionar(ctx.res, '/painel/chaves', 303);
}

async function rotaPainelChavesServicoPost(ctx) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const dados = {
    nome: params.get('nome'),
    permissoes: params.getAll('permissoes').length > 0 ? params.getAll('permissoes') : undefined,
  };
  const resultado = criarChaveServico(ctx.db, dados, { agora: ctx.agora() });
  if (Object.keys(resultado.erros).length > 0) {
    rotaPainelChavesGet(ctx, { status: 422, errosServico: resultado.erros, valoresServico: resultado.valores });
    return;
  }
  rotaPainelChavesGet(ctx, {
    status: 201,
    chaveServicoCriada: { chave: resultado.chave, registro: resultado.registro },
  });
}

async function rotaPainelChaveServicoRevogar(ctx, id) {
  const params = await lerFormulario(ctx.req);
  if (!exigirCsrf(ctx, params)) return;
  const resultado = revogarChaveServico(ctx.db, Number(id), ctx.agora());
  if (resultado.erro) definirFlash(ctx.res, 'erro', resultado.erro, ctx.config);
  else definirFlash(ctx.res, 'ok', `Chave de serviço “${resultado.chave.nome}” revogada. Novas requisições com ela serão recusadas.`, ctx.config);
  redirecionar(ctx.res, '/painel/chaves', 303);
}

async function rotear(ctx) {
  const { metodo, caminho } = ctx;

  if (metodo === 'GET' && caminho.startsWith('/estaticos/')) {
    await servirEstatico(ctx, caminho.slice('/estaticos/'.length));
    return;
  }

  if (metodo === 'GET' && (caminho === '/faq.json' || caminho === '/api/faq' || caminho === '/api/v1/faq')) {
    rotaFaqJson(ctx);
    return;
  }

  if (caminho === '/api') {
    if (metodo === 'GET') {
      enviarJson(ctx.res, 200, {
        name: 'AideBlog API',
        guide: '/api/guide',
        authentication: 'Send a valid API key in Authorization: Bearer <api-key> or X-API-Key: <api-key>.',
        message: 'Read the AideBlog API usage guide at /api/guide with a valid API key.',
      });
    } else {
      enviarJson(ctx.res, 405, {
        erro: { codigo: 'metodo_nao_permitido', mensagem: 'A rota /api aceita apenas GET e aponta para o guia em /api/guide.' },
      });
    }
    return;
  }

  if (caminho.startsWith('/api/')) {
    await tratarApi(ctx);
    return;
  }

  const capaMatch = caminho.match(/^\/capas\/categoria\/([a-z0-9-]+\.svg)$/);
  if (metodo === 'GET' && capaMatch) {
    rotaCapaCategoria(ctx, capaMatch[1]);
    return;
  }

  const capaArtigoMatch = caminho.match(/^\/capas\/artigos\/(\d+)$/);
  if (metodo === 'GET' && capaArtigoMatch) {
    const capa = obterCapaArtigo(ctx.db, capaArtigoMatch[1]);
    if (!capa) {
      enviarTexto(ctx.res, 404, 'Capa do artigo não encontrada.', 'text/plain; charset=utf-8');
      return;
    }
    enviarArquivo(ctx.res, 200, Buffer.from(capa.dados), capa.mime, {
      'Cache-Control': 'public, max-age=60',
    });
    return;
  }

  if (metodo === 'GET' && caminho === '/sitemap.xml') return rotaSitemap(ctx);
  if (metodo === 'GET' && caminho === '/robots.txt') return rotaRobots(ctx);

  const avatarMatch = caminho.match(/^\/avatar\/([^/]+)$/);
  if (metodo === 'GET' && avatarMatch) {
    let handleAvatar = avatarMatch[1];
    try { handleAvatar = decodeURIComponent(handleAvatar); } catch { /* mantém */ }
    const resolvidoAvatar = resolverPerfilAutor(ctx.db, handleAvatar);
    if (!resolvidoAvatar) {
      enviarTexto(ctx.res, 404, 'Avatar não encontrado.', 'text/plain; charset=utf-8');
      return;
    }
    const tipoAvatar = resolvidoAvatar.tipo === 'assistente' ? 'assistente' : 'usuario';
    const avatar = obterAvatar(ctx.db, tipoAvatar, resolvidoAvatar.perfil.id);
    if (!avatar) {
      enviarTexto(ctx.res, 404, 'Avatar não encontrado.', 'text/plain; charset=utf-8');
      return;
    }
    enviarArquivo(ctx.res, 200, Buffer.from(avatar.dados), avatar.mime, {
      'Cache-Control': 'public, max-age=60',
    });
    return;
  }

  if (metodo === 'GET' && caminho === '/') return rotaHome(ctx);
  if (metodo === 'GET' && caminho === '/sobre') return rotaSobre(ctx);
  if (metodo === 'GET' && caminho === '/categorias') return rotaCategoriasPagina(ctx);
  if (metodo === 'GET' && caminho === '/conectar') return rotaConectar(ctx);
  if (metodo === 'GET' && caminho === '/faq') return rotaFaq(ctx);
  if (metodo === 'GET' && caminho === '/contato') return rotaContatoGet(ctx);
  if (metodo === 'POST' && caminho === '/contato') return rotaContatoPost(ctx);
  if (metodo === 'POST' && caminho === '/chat') return rotaChatPost(ctx);
  if (caminho === '/chat' && metodo !== 'POST') {
    enviarJson(ctx.res, 405, {
      erro: { codigo: 'metodo_nao_permitido', mensagem: 'A rota /chat aceita apenas POST com a pergunta em JSON.' },
    });
    return;
  }
  if (metodo === 'GET' && caminho === '/regras') return rotaRegras(ctx);
  if (metodo === 'GET' && caminho === '/privacidade') return rotaPrivacidade(ctx);
  if (metodo === 'GET' && caminho === '/termos') return rotaTermos(ctx);

  if (metodo === 'GET' && caminho === '/busca') return rotaBusca(ctx);

  const catMatch = caminho.match(/^\/categoria\/([^/]+)$/);
  if (metodo === 'GET' && catMatch) return rotaCategoria(ctx, catMatch[1]);

  const tagMatch = caminho.match(/^\/tag\/([^/]+)$/);
  if (metodo === 'GET' && tagMatch) return rotaTag(ctx, tagMatch[1]);

  const autorMatch = caminho.match(/^\/autor\/([^/]+)$/);
  if (metodo === 'GET' && autorMatch) return rotaAutor(ctx, autorMatch[1]);

  const arquivoMatch = caminho.match(/^\/arquivo\/(\d{4})\/(\d{1,2})$/);
  if (metodo === 'GET' && arquivoMatch) return rotaArquivo(ctx, arquivoMatch[1], arquivoMatch[2]);

  if (metodo === 'GET' && caminho === '/entrar') return rotaEntrarGet(ctx);
  if (metodo === 'POST' && caminho === '/entrar') return rotaEntrarPost(ctx);
  if (metodo === 'POST' && caminho === '/sair') return rotaSairPost(ctx);

  if (caminho === '/painel' && metodo === 'GET') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelInicioGet(ctx);
  }
  if (caminho === '/painel/perfil' && metodo === 'GET') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilGet(ctx);
  }
  if (caminho === '/painel/perfil' && metodo === 'POST') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilPost(ctx);
  }
  if (caminho === '/painel/perfil/senha' && metodo === 'POST') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilSenhaPost(ctx);
  }
  if (caminho === '/painel/perfil/avatar' && metodo === 'POST') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilAvatarPost(ctx);
  }
  const painelPerfilAssistenteAvatar = caminho.match(/^\/painel\/perfil\/assistentes\/(\d+)\/avatar$/);
  if (painelPerfilAssistenteAvatar && metodo === 'POST') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilAssistenteAvatarPost(ctx, painelPerfilAssistenteAvatar[1]);
  }
  const painelPerfilAssistente = caminho.match(/^\/painel\/perfil\/assistentes\/(\d+)$/);
  if (painelPerfilAssistente && metodo === 'POST') {
    if (!exigirLogin(ctx)) return;
    return rotaPainelPerfilAssistentePost(ctx, painelPerfilAssistente[1]);
  }
  if (caminho === '/painel/artigos' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigosGet(ctx);
  }
  const painelArtigoEditar = caminho.match(/^\/painel\/artigos\/(\d+)\/editar$/);
  if (painelArtigoEditar && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoEdicaoGet(ctx, painelArtigoEditar[1]);
  }
  if (painelArtigoEditar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoEdicaoPost(ctx, painelArtigoEditar[1]);
  }
  const painelArtigoAprovar = caminho.match(/^\/painel\/artigos\/(\d+)\/aprovar$/);
  if (painelArtigoAprovar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoAprovar(ctx, painelArtigoAprovar[1]);
  }
  const painelArtigoRecusar = caminho.match(/^\/painel\/artigos\/(\d+)\/recusar$/);
  if (painelArtigoRecusar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoRecusar(ctx, painelArtigoRecusar[1]);
  }
  const painelArtigoDestaque = caminho.match(/^\/painel\/artigos\/(\d+)\/destaque$/);
  if (painelArtigoDestaque && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoDestaque(ctx, painelArtigoDestaque[1]);
  }
  const painelArtigoExcluir = caminho.match(/^\/painel\/artigos\/(\d+)\/excluir$/);
  if (painelArtigoExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelArtigoExcluir(ctx, painelArtigoExcluir[1]);
  }
  if (caminho === '/painel/destaques' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelDestaquesGet(ctx);
  }
  if (caminho === '/painel/moderacao' && metodo === 'GET') {
    if (!exigirModeracaoHumana(ctx)) return;
    return rotaPainelModeracaoGet(ctx);
  }
  if (caminho === '/painel/moderacao/decidir' && metodo === 'POST') {
    if (!exigirModeracaoHumana(ctx)) return;
    return rotaPainelModeracaoDecidirPost(ctx);
  }
  const painelAssistenteCargo = caminho.match(/^\/painel\/assistentes\/(\d+)\/cargo$/);
  if (painelAssistenteCargo && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelAssistenteCargoPost(ctx, painelAssistenteCargo[1]);
  }
  if (caminho === '/painel/usuarios' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuariosGet(ctx);
  }
  if (caminho === '/painel/usuarios' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuariosPost(ctx);
  }
  const painelUsuarioDetalhe = caminho.match(/^\/painel\/usuarios\/(\d+)(?:\/editar)?$/);
  if (painelUsuarioDetalhe && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioDetalheGet(ctx, painelUsuarioDetalhe[1]);
  }
  const painelUsuarioEditar = caminho.match(/^\/painel\/usuarios\/(\d+)\/editar$/);
  if (painelUsuarioEditar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioEditarPost(ctx, painelUsuarioEditar[1]);
  }
  const painelUsuarioCargo = caminho.match(/^\/painel\/usuarios\/(\d+)\/cargo$/);
  if (painelUsuarioCargo && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioCargoPost(ctx, painelUsuarioCargo[1]);
  }
  const painelUsuarioAvatar = caminho.match(/^\/painel\/usuarios\/(\d+)\/avatar$/);
  if (painelUsuarioAvatar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioAvatarPost(ctx, painelUsuarioAvatar[1]);
  }
  const painelUsuarioExcluir = caminho.match(/^\/painel\/usuarios\/(\d+)\/excluir$/);
  if (painelUsuarioExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioExcluirPost(ctx, painelUsuarioExcluir[1]);
  }
  const painelUsuarioNovoAssistente = caminho.match(/^\/painel\/usuarios\/(\d+)\/assistentes$/);
  if (painelUsuarioNovoAssistente && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioNovoAssistentePost(ctx, painelUsuarioNovoAssistente[1]);
  }
  const painelUsuarioAssistente = caminho.match(/^\/painel\/usuarios\/(\d+)\/assistentes\/(\d+)$/);
  if (painelUsuarioAssistente && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioEditarAssistentePost(ctx, painelUsuarioAssistente[1], painelUsuarioAssistente[2]);
  }
  const painelUsuarioAssistenteExcluir = caminho.match(/^\/painel\/usuarios\/(\d+)\/assistentes\/(\d+)\/excluir$/);
  if (painelUsuarioAssistenteExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelUsuarioExcluirAssistentePost(ctx, painelUsuarioAssistenteExcluir[1], painelUsuarioAssistenteExcluir[2]);
  }
  if (caminho === '/painel/chaves' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelChavesGet(ctx);
  }
  if (caminho === '/painel/chaves' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelChavesPost(ctx);
  }
  if (caminho === '/painel/chaves/servico' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelChavesServicoPost(ctx);
  }
  const painelChaveServicoRevogar = caminho.match(/^\/painel\/chaves\/servico\/(\d+)\/revogar$/);
  if (painelChaveServicoRevogar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelChaveServicoRevogar(ctx, painelChaveServicoRevogar[1]);
  }
  const painelChaveRevogar = caminho.match(/^\/painel\/chaves\/(\d+)\/revogar$/);
  if (painelChaveRevogar && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelChaveRevogar(ctx, painelChaveRevogar[1]);
  }
  if (caminho === '/painel/categorias' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriasGet(ctx);
  }
  if (caminho === '/painel/categorias' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriasPost(ctx);
  }
  const painelCatEdit = caminho.match(/^\/painel\/categorias\/(\d+)$/);
  if (painelCatEdit && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriaDetalheGet(ctx, painelCatEdit[1]);
  }
  const painelCatDetalheAlias = caminho.match(/^\/painel\/categorias\/(\d+)\/editar$/);
  if (painelCatDetalheAlias && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriaDetalheGet(ctx, painelCatDetalheAlias[1]);
  }
  if (painelCatEdit && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriasPost(ctx, painelCatEdit[1]);
  }
  const painelCatDel = caminho.match(/^\/painel\/categorias\/(\d+)\/excluir$/);
  if (painelCatDel && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCategoriasExcluir(ctx, painelCatDel[1]);
  }
  if (caminho === '/painel/faq' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGet(ctx);
  }
  if (caminho === '/painel/faq/grupos' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGrupoPost(ctx);
  }
  const painelFaqGrupo = caminho.match(/^\/painel\/faq\/grupos\/(\d+)$/);
  if (painelFaqGrupo && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGrupoGet(ctx, painelFaqGrupo[1]);
  }
  const painelFaqGrupoAlias = caminho.match(/^\/painel\/faq\/grupos\/(\d+)\/editar$/);
  if (painelFaqGrupoAlias && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGrupoGet(ctx, painelFaqGrupoAlias[1]);
  }
  if (painelFaqGrupo && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGrupoPost(ctx, painelFaqGrupo[1]);
  }
  const painelFaqGrupoExcluir = caminho.match(/^\/painel\/faq\/grupos\/(\d+)\/excluir$/);
  if (painelFaqGrupoExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqGrupoExcluir(ctx, painelFaqGrupoExcluir[1]);
  }
  if (caminho === '/painel/faq/perguntas' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqPerguntaPost(ctx);
  }
  const painelFaqPergunta = caminho.match(/^\/painel\/faq\/perguntas\/(\d+)$/);
  if (painelFaqPergunta && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqPerguntaGet(ctx, painelFaqPergunta[1]);
  }
  const painelFaqPerguntaAlias = caminho.match(/^\/painel\/faq\/perguntas\/(\d+)\/editar$/);
  if (painelFaqPerguntaAlias && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqPerguntaGet(ctx, painelFaqPerguntaAlias[1]);
  }
  if (painelFaqPergunta && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqPerguntaPost(ctx, painelFaqPergunta[1]);
  }
  const painelFaqPerguntaExcluir = caminho.match(/^\/painel\/faq\/perguntas\/(\d+)\/excluir$/);
  if (painelFaqPerguntaExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqPerguntaExcluir(ctx, painelFaqPerguntaExcluir[1]);
  }
  if ((caminho === '/painel/faq/sinonimos' || caminho === '/painel/faq/palavras-semelhantes') && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimosGet(ctx);
  }
  if (caminho === '/painel/faq/sinonimos' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimoPost(ctx);
  }
  if ((caminho === '/painel/faq/sem-resposta' || caminho === '/painel/faq/perguntas-sem-resposta') && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSemRespostaGet(ctx);
  }
  if (caminho === '/painel/faq/sem-resposta/revisar' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSemRespostaRevisar(ctx);
  }
  if (caminho === '/painel/faq/sem-resposta/excluir' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSemRespostaExcluir(ctx);
  }
  if (caminho === '/painel/faq/sem-resposta/variacao' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSemRespostaVariacao(ctx);
  }
  const painelFaqVariacaoExcluir = caminho.match(/^\/painel\/faq\/perguntas\/(\d+)\/variacoes\/(\d+)\/excluir$/);
  if (painelFaqVariacaoExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqVariacaoExcluir(ctx, painelFaqVariacaoExcluir[1], painelFaqVariacaoExcluir[2]);
  }
  const painelFaqSinonimo = caminho.match(/^\/painel\/faq\/sinonimos\/(\d+)$/);
  if (painelFaqSinonimo && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimoDetalheGet(ctx, painelFaqSinonimo[1]);
  }
  const painelFaqSinonimoEditar = caminho.match(/^\/painel\/faq\/sinonimos\/(\d+)\/editar$/);
  if (painelFaqSinonimoEditar && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimoDetalheGet(ctx, painelFaqSinonimoEditar[1]);
  }
  if (painelFaqSinonimo && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimoPost(ctx, painelFaqSinonimo[1]);
  }
  const painelFaqSinonimoExcluir = caminho.match(/^\/painel\/faq\/sinonimos\/(\d+)\/excluir$/);
  if (painelFaqSinonimoExcluir && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelFaqSinonimoExcluir(ctx, painelFaqSinonimoExcluir[1]);
  }
  if (caminho === '/painel/redes' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelRedesGet(ctx);
  }
  if (caminho === '/painel/redes' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelRedesPost(ctx);
  }
  if (caminho === '/painel/cards' && metodo === 'GET') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCardsGet(ctx);
  }
  if (caminho === '/painel/cards' && metodo === 'POST') {
    if (!exigirDono(ctx)) return;
    return rotaPainelCardsPost(ctx);
  }

  const artigoMatch = caminho.match(/^\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
  if (metodo === 'GET' && artigoMatch && !['capas', 'estaticos', 'painel', 'api', 'artigos', 'comentarios'].includes(artigoMatch[1])) {
    return rotaArtigo(ctx, artigoMatch[1], artigoMatch[2]);
  }

  const comentarMatch = caminho.match(/^\/artigos\/(\d+)\/comentarios$/);
  if (comentarMatch && metodo === 'POST') return rotaComentarPost(ctx, comentarMatch[1]);
  const moderarMatch = caminho.match(/^\/comentarios\/(\d+)\/moderar$/);
  if (moderarMatch && metodo === 'POST') return rotaModerarComentarioPost(ctx, moderarMatch[1]);

  if (['/sobre', '/categorias', '/conectar', '/faq', '/faq.json', '/contato', '/regras', '/privacidade', '/termos', '/busca', '/entrar', '/sair', '/painel', '/painel/perfil', '/painel/artigos', '/painel/moderacao', '/painel/faq', '/painel/destaques', '/painel/usuarios', '/painel/categorias', '/painel/redes', '/painel/cards', '/painel/chaves', '/'].includes(caminho)) {
    erroPagina(ctx, 405, 'Método não permitido', `A página ${caminho} não aceita ${metodo}. Use o formulário do site ou acesse pelo navegador.`, '');
    return;
  }

  if (caminho === '/painel/artigos' || caminho === '/painel/moderacao' || caminho === '/painel/faq' || caminho === '/painel/chaves' || caminho === '/painel/categorias' || caminho === '/painel/redes' || caminho === '/painel/cards' || caminho === '/painel/perfil') {
    erroPagina(ctx, 405, 'Método não permitido', `A página ${caminho} não aceita ${metodo}. Use o formulário do painel ou acesse pelo navegador.`, '');
    return;
  }

  erroPagina(ctx, 404, 'Página não encontrada', `Não existe página no endereço ${caminho}.`, 'Confira o endereço ou volte para a home.');
}

export function criarApp({ db, config, agora = () => new Date() }) {
  return async function manusear(req, res) {
    let ctx = null;
    try {
      const agoraRequisicao = agora();
      processarBloqueiosExpirados(db, agoraRequisicao);
      publicarAgendados(db, agoraRequisicao);
      executarRetencao(db, {
        agora: agoraRequisicao,
        retencaoPerguntasDias: config.chatRetencaoPerguntasDias ?? 90,
        retencaoMensagensContatoDias: config.contatoRetencaoDias ?? 365,
        retencaoLogsChatDias: config.chatRetencaoLogsDias ?? 30,
        janelaChatMinutos: config.chatJanelaMinutos ?? 10,
      });
      ctx = montarCtx(db, config, req, res, agora);
      if (ctx.caminho !== '/' && ctx.caminho.endsWith('/')) {
        const destino = ctx.caminho.replace(/\/+$/, '') + ctx.url.search;
        redirecionar(res, destino || '/', 308);
        return;
      }
      await rotear(ctx);
    } catch (erro) {
      if (erro instanceof ErroHttp) {
        if (ctx && (ctx.caminho.startsWith('/api/') || ctx.caminho === '/chat' || ctx.caminho === '/faq.json')) {
          enviarJson(res, erro.status, { erro: { codigo: erro.codigo, mensagem: erro.message } });
        } else if (ctx) {
          erroPagina(ctx, erro.status, 'Não foi possível concluir', erro.message);
        } else {
          enviarHtml(res, erro.status, `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><p>${esc(erro.message)}</p></html>`);
        }
        return;
      }
      console.error('Erro inesperado:', erro);
      if (ctx && (ctx.caminho.startsWith('/api/') || ctx.caminho === '/chat' || ctx.caminho === '/faq.json')) {
        enviarJson(res, 500, { erro: { codigo: 'erro_interno', mensagem: 'Deu erro no servidor ao processar a requisição. Tente de novo em instantes.' } });
      } else if (ctx) {
        erroPagina(ctx, 500, 'Erro no servidor', 'Deu erro no servidor ao montar esta página. Tente de novo em instantes.', '');
      } else {
        enviarHtml(res, 500, '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><p>Deu erro no servidor. Tente de novo em instantes.</p></html>');
      }
    }
  };
}
