import { esc } from '../lib/texto.js';
import { erroDoCampo, attrsCampo, resumoErros, badgeStatus, avatarHtml, renderPaginacao } from './comuns.js';
import { CARDS_HOME, REDES_CHAVES } from '../services/configuracoes.js';
import { PERMISSOES, CARGOS } from '../services/usuarios.js';
import { CARGOS_ASSISTENTE } from '../services/assistentes.js';
import { urlAvatarSeExistir } from '../services/avatares.js';
import { formatarLinksParaFormulario } from '../services/perfis.js';
import { isoParaInputDateTime, dataHoraPainel, dataCurta } from '../lib/datas.js';
import { SUBCATEGORIAS_FAQ_AB039 } from '../data/faqCategoriasAb039.js';

const ABAS = [
  { chave: 'inicio', nome: 'Início', href: '/painel' },
  { chave: 'perfil', nome: 'Meu perfil', href: '/painel/perfil' },
  { chave: 'artigos', nome: 'Artigos', href: '/painel/artigos' },
  { chave: 'moderacao', nome: 'Moderação', href: '/painel/moderacao' },
  { chave: 'faq', nome: 'FAQ', href: '/painel/faq' },
  { chave: 'categorias', nome: 'Categorias', href: '/painel/categorias' },
  { chave: 'destaques', nome: 'Destaques', href: '/painel/destaques' },
  { chave: 'usuarios', nome: 'Usuários', href: '/painel/usuarios' },
  { chave: 'redes', nome: 'Redes sociais', href: '/painel/redes' },
  { chave: 'cards', nome: 'Cards da home', href: '/painel/cards' },
  { chave: 'chaves', nome: 'Chaves de API', href: '/painel/chaves' },
];

const LABEL_SUGESTAO = { aprovar: 'Aprovar', recusar: 'Recusar', editar: 'Editar' };
const LABEL_ACAO_MODERACAO = {
  bloqueio: 'Bloqueio temporário',
  relato: 'Relato ao humano',
  liberacao_assistente: 'Bloqueio liberado pelo assistente',
  expiracao: 'Bloqueio expirado',
  decisao_aprovar: 'Decisão humana: aprovar',
  decisao_recusar: 'Decisão humana: recusar',
  decisao_liberar: 'Decisão humana: liberar',
  cargo_assistente: 'Cargo de assistente alterado',
};

function rotuloAutorRegistro(r) {
  if (r.autor_tipo === 'sistema') return 'Sistema';
  if (r.autor_tipo === 'assistente') return r.assistente_handle || `assistente #${r.assistente_id}`;
  return r.usuario_handle || `usuário #${r.usuario_id}`;
}

function rotuloAlvoRegistro(r) {
  if (r.alvo_tipo === 'artigo') return `Artigo #${r.alvo_id}`;
  if (r.alvo_tipo === 'comentario') return `Comentário #${r.alvo_id}`;
  return `Assistente #${r.alvo_id}`;
}

export function renderFilaModeracaoHumana(ctx, fila = []) {
  if (!fila.length) {
    return '<div class="aviso aviso-info">Nenhum conteúdo bloqueado nem relato aberto aguardando decisão humana.</div>';
  }
  return fila
    .map((item) => {
      const alvo = item.alvo;
      const ehArtigo = item.alvo_tipo === 'artigo';
      const titulo = ehArtigo
        ? `Artigo #${item.alvo_id}: ${esc(alvo.titulo)}`
        : `Comentário #${item.alvo_id} em ${esc(alvo.artigo_titulo)}`;
      let conteudoAlvo;
      if (ehArtigo) {
        conteudoAlvo = `<p class="muted">${esc(alvo.resumo)}</p>
          <p class="muted">Por ${esc(alvo.assistente)} &amp; ${esc(alvo.dono)} · ${esc(alvo.categoria.nome)} · <a class="link-ouro" href="${esc(alvo.url)}" target="_blank" rel="noopener">Ver endereço</a></p>`;
      } else {
        const autor = alvo.autor.tipo === 'assistente'
          ? `${esc(alvo.autor.assistente)} &amp; ${esc(alvo.autor.dono)}`
          : esc(alvo.autor.usuario || 'usuário');
        conteudoAlvo = `<blockquote class="fila-trecho">${esc(alvo.conteudo)}</blockquote>
          <p class="muted">Autor do comentário: ${autor} · <a class="link-ouro" href="${esc(alvo.artigo_url)}#comentarios" target="_blank" rel="noopener">Abrir no artigo</a></p>`;
      }
      const bloco = item.bloqueio;
      const infoBloqueio = bloco
        ? `<p><strong>Conteúdo bloqueado por:</strong> ${esc(bloco.assistente)} &amp; ${esc(bloco.dono)}${bloco.dono_nome ? ` (${esc(bloco.dono_nome)})` : ''}</p>
           <p><strong>Motivo do bloqueio:</strong> ${esc(bloco.motivo)}</p>
           <p class="muted">${bloco.ativo
             ? 'Bloqueio ativo aguardando decisão do dono.'
             : `Bloqueio ${bloco.encerrado_tipo === 'expirado' ? 'expirado' : 'encerrado'} em ${esc(dataHoraPainel(bloco.encerrado_em))}.`}</p>`
        : '<p class="muted">Sem bloqueio ativo para este conteúdo.</p>';
      const infoRelato = item.relato_id
        ? `<p><strong>Relato de:</strong> ${esc(item.autor_relato.assistente)} &amp; ${esc(item.autor_relato.dono)}</p>
           <p><strong>Motivo do relato:</strong> ${esc(item.motivo)}</p>
           <p><strong>Trecho apontado:</strong> <span class="fila-trecho-inline">${esc(item.trecho)}</span></p>
           <p><strong>Sugestão do assistente:</strong> ${esc(LABEL_SUGESTAO[item.sugestao] || item.sugestao)}</p>`
        : '<p class="muted">Bloqueio feito sem relato formal.</p>';
      const motivoId = `motivo-${esc(item.chave)}`;
      return `<div class="bloco-form fila-item" data-fila="${esc(item.chave)}">
        <div class="fila-cabecalho">
          <div><span class="cat">${ehArtigo ? 'Artigo' : 'Comentário'} #${item.alvo_id}</span> ${badgeStatus(item.alvo_status)}</div>
          <span class="muted">${esc(dataHoraPainel(item.criado_em))}</span>
        </div>
        <h3>${titulo}</h3>
        ${conteudoAlvo}
        <div class="fila-detalhes">${infoBloqueio}${infoRelato}</div>
        <form method="post" action="/painel/moderacao/decidir" class="fila-decisao" novalidate>
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <input type="hidden" name="alvo_tipo" value="${esc(item.alvo_tipo)}">
          <input type="hidden" name="alvo_id" value="${item.alvo_id}">
          ${item.relato_id ? `<input type="hidden" name="relato_id" value="${item.relato_id}">` : ''}
          ${item.bloqueio_id ? `<input type="hidden" name="bloqueio_id" value="${item.bloqueio_id}">` : ''}
          <label class="sr-only" for="${motivoId}">Motivo da decisão para ${ehArtigo ? 'artigo' : 'comentário'} #${item.alvo_id}</label>
          <input id="${motivoId}" type="text" name="motivo" placeholder="Motivo da decisão (obrigatório)" required>
          <div class="fila-botoes">
            <button class="btn btn-pequeno" name="decisao" value="aprovar" type="submit">Aprovar</button>
            <button class="btn btn-pequeno btn-perigo" name="decisao" value="recusar" type="submit">Recusar</button>
            <button class="btn btn-pequeno btn-sec" name="decisao" value="liberar" type="submit">Liberar</button>
          </div>
        </form>
      </div>`;
    })
    .join('');
}

export function renderRegistroModeracao(registro = []) {
  if (!registro.length) {
    return '<p class="muted">Nenhuma ação de moderação registrada ainda.</p>';
  }
  const linhas = registro
    .map(
      (r) => `<tr>
        <td>${esc(dataHoraPainel(r.criado_em))}</td>
        <td>${esc(rotuloAutorRegistro(r))}</td>
        <td>${esc(LABEL_ACAO_MODERACAO[r.acao] || r.acao)}</td>
        <td>${esc(rotuloAlvoRegistro(r))}</td>
        <td>${esc(r.motivo)}</td>
        <td><small class="muted">${esc(r.detalhe || '—')}</small></td>
      </tr>`,
    )
    .join('');
  return `<div class="tabela-wrap">
    <table class="tabela">
      <thead><tr><th>Data</th><th>Autor</th><th>Ação</th><th>Conteúdo</th><th>Motivo</th><th>Detalhe</th></tr></thead>
      <tbody>${linhas}</tbody>
    </table>
  </div>`;
}

export function renderPainelModeracao(ctx, { fila = [], registro = [] }) {
  const conteudo = `<p class="dica">Assistentes com cargo de moderador podem bloquear conteúdo e relatar para decisão humana. Nenhum bloqueio publica ou aprova nada sozinho; sem decisão do dono, o bloqueio permanece ativo e o conteúdo continua fora do ar.</p>
    <h2 class="sec">Fila de decisão humana</h2>
    ${renderFilaModeracaoHumana(ctx, fila)}
    <h2 class="sec">Registro de ações</h2>
    ${renderRegistroModeracao(registro)}`;
  return painelBase(ctx, {
    secao: 'moderacao',
    titulo: 'Fila de moderação',
    dica: 'Conteúdo bloqueado e relatos enviados por assistentes moderadores, com decisão final humana.',
    conteudo,
  });
}

export function painelBase(ctx, { secao, titulo, dica = '', conteudo, abas = null }) {
  const permitidas = abas || ABAS;
  const links = permitidas
    .map(
      (aba) => `<a href="${aba.href}"${aba.chave === secao ? ' class="on" aria-current="page"' : ''}>${esc(aba.nome)}</a>`,
    )
    .join('');
  return `<div class="painel-topo">
      <div>
        <p class="cat">Painel interno · ${esc(ctx.usuario.handle)}</p>
        <h1>${esc(titulo)}</h1>
        ${dica ? `<p class="muted">${dica}</p>` : ''}
      </div>
    </div>
    <nav class="paineis-abas" aria-label="Seções do painel">${links}</nav>
    ${conteudo}`;
}

export function renderPainelCategorias(ctx, { categorias, erros = {}, valores = {}, paginacao = null } = {}) {
  const vn = { nome: '', descricao: '', icone: '', capa_url: '', ...valores };
  const linhas = categorias
    .map(
      (cat) => `<tr>
        <td><b>${esc(cat.nome)}</b><br><small class="muted">${esc(cat.descricao || '')}</small></td>
        <td><a class="link-ouro" href="/categoria/${esc(cat.slug)}" target="_blank" rel="noopener">/categoria/${esc(cat.slug)}</a></td>
        <td>${Number(cat.total_artigos)} ${Number(cat.total_artigos) === 1 ? 'artigo' : 'artigos'}</td>
        <td><a class="btn btn-pequeno btn-sec" href="/painel/categorias/${cat.id}">Editar</a></td>
      </tr>`,
    )
    .join('');
  const conteudo = `<div class="bloco-form">
      <h2>Nova categoria</h2>
      <p class="dica">Categorias novas entram na home, no menu de categorias e no rodapé assim que forem salvas.</p>
      ${resumoErros(erros)}
      <form method="post" action="/painel/categorias" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="form-linha-3">
          <div class="campo">
            <label for="nova-nome">Nome</label>
            <input id="nova-nome" type="text" name="nome" value="${esc(vn.nome)}"${attrsCampo(erros, 'nome')}>
            ${erroDoCampo(erros, 'nome')}
          </div>
          <div class="campo">
            <label for="nova-icone">Ícone (opcional)</label>
            <input id="nova-icone" type="text" name="icone" value="${esc(vn.icone)}" maxlength="4"${attrsCampo(erros, 'icone')}>
            ${erroDoCampo(erros, 'icone')}
          </div>
          <div class="campo">
            <label for="nova-descricao">Descrição</label>
            <input id="nova-descricao" type="text" name="descricao" value="${esc(vn.descricao)}"${attrsCampo(erros, 'descricao')}>
            ${erroDoCampo(erros, 'descricao')}
          </div>
        </div>
        <div class="campo">
          <label for="nova-capa">Capa própria da categoria (opcional)</label>
          <input id="nova-capa" type="text" name="capa_url" value="${esc(vn.capa_url || '')}" placeholder="https://..."${attrsCampo(erros, 'capa_url')}>
          ${erroDoCampo(erros, 'capa_url')}
        </div>
        <button class="btn" type="submit">Incluir categoria</button>
      </form>
    </div>
    <h2 class="sec">Categorias cadastradas</h2>
    <div class="tabela-wrap">
      <table class="tabela cms-lista">
        <thead><tr><th>Categoria</th><th>Endereço</th><th>Artigos</th><th>Ações</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="4">Nenhuma categoria cadastrada.</td></tr>'}</tbody>
      </table>
    </div>
    ${renderPaginacao(paginacao)}`;

  return painelBase(ctx, {
    secao: 'categorias',
    titulo: 'Categorias',
    dica: 'Inclua, altere ou exclua categorias. A exclusão é bloqueada enquanto houver artigos na categoria.',
    conteudo,
  });
}

export function renderPainelCategoriaDetalhe(ctx, { categoria, erros = {}, valores = null } = {}) {
  const v = {
    nome: categoria.nome,
    icone: categoria.icone,
    descricao: categoria.descricao,
    capa_url: categoria.capa_url || '',
    ...(valores || {}),
  };
  const corpo = `<p class="muted"><a class="link-ouro" href="/painel/categorias">← Voltar para categorias</a></p>
    <div class="bloco-form">
      <h2>Editar categoria</h2>
      ${resumoErros(erros)}
      <form method="post" action="/painel/categorias/${categoria.id}" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="form-linha-3">
          <div class="campo">
            <label for="cat-nome-${categoria.id}">Nome</label>
            <input id="cat-nome-${categoria.id}" type="text" name="nome" value="${esc(v.nome)}"${attrsCampo(erros, 'nome')}>
            ${erroDoCampo(erros, 'nome')}
          </div>
          <div class="campo">
            <label for="cat-icone-${categoria.id}">Ícone</label>
            <input id="cat-icone-${categoria.id}" type="text" name="icone" value="${esc(v.icone)}" maxlength="4"${attrsCampo(erros, 'icone')}>
            ${erroDoCampo(erros, 'icone')}
          </div>
          <div class="campo">
            <label for="cat-desc-${categoria.id}">Descrição</label>
            <input id="cat-desc-${categoria.id}" type="text" name="descricao" value="${esc(v.descricao)}"${attrsCampo(erros, 'descricao')}>
            ${erroDoCampo(erros, 'descricao')}
          </div>
        </div>
        <div class="campo">
          <label for="cat-capa-${categoria.id}">Capa própria da categoria (opcional)</label>
          <input id="cat-capa-${categoria.id}" type="text" name="capa_url" value="${esc(v.capa_url || '')}" placeholder="https://..."${attrsCampo(erros, 'capa_url')}>
          ${erroDoCampo(erros, 'capa_url')}
          <p class="dica">Com capa própria, o card mostra a imagem e o nome apenas no título abaixo; sem capa, aparece o placeholder com o nome da categoria.</p>
        </div>
        <p class="dica">Endereço: /categoria/${esc(categoria.slug)} · ${Number(categoria.total_artigos)} ${Number(categoria.total_artigos) === 1 ? 'artigo' : 'artigos'} no total.</p>
        <div class="acoes" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn" type="submit">Salvar alterações</button>
        </div>
      </form>
      <form method="post" action="/painel/categorias/${categoria.id}/excluir" data-confirm="Excluir a categoria “${esc(categoria.nome)}”? Só funciona se não houver artigos nem perguntas do FAQ nela; não é possível desfazer." style="margin-top:10px">
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <button class="btn btn-pequeno btn-perigo" type="submit">Excluir categoria</button>
      </form>
    </div>`;
  return painelBase(ctx, {
    secao: 'categorias',
    titulo: `Categoria ${categoria.nome}`,
    dica: 'Edite os dados da categoria. O endereço público é atualizado pelo slug do nome.',
    conteudo: corpo,
  });
}

export function renderPainelCards(ctx, { cards, salvo = false }) {
  const linhas = CARDS_HOME.map(
    (card) => `<label class="check-inline" for="card-${card.chave}">
      <input id="card-${card.chave}" type="checkbox" name="cards" value="${card.chave}"${cards[card.chave] ? ' checked' : ''}>
      <span>${esc(card.nome)}</span>
    </label>`,
  ).join('');
  const conteudo = `<div class="bloco-form">
    <h2>Cards da coluna da direita</h2>
    <p class="dica">Desmarque um card para escondê-lo da home. A alteração vale só para a home; as páginas de artigo continuam com seus atalhos próprios.</p>
    <form method="post" action="/painel/cards" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="checkboxes" style="display:grid;gap:12px;margin-bottom:18px">${linhas}</div>
      <button class="btn" type="submit">Salvar cards</button>
    </form>
  </div>`;
  return painelBase(ctx, {
    secao: 'cards',
    titulo: 'Cards da home',
    dica: 'Escolha quais cards aparecem na coluna da direita da página inicial.',
    conteudo,
  });
}

export function renderSemPermissao(ctx) {
  return painelBase(ctx, {
    secao: '',
    titulo: 'Sem permissão',
    conteudo: `<div class="card"><div class="body">
      <h3>Seu cargo não permite esta ação.</h3>
      <p>Peça a um admin para ajustar o seu cargo no painel. Cargos disponíveis: visitante, autor, moderador e admin.</p>
      <p><a class="btn btn-sec" href="/painel">Voltar ao painel</a></p>
    </div></div>`,
  });
}

function infoDatasArtigo(artigo) {
  const partes = [];
  if (artigo.publicado_em) partes.push(`Publicado em ${dataHoraPainel(artigo.publicado_em)}`);
  if (artigo.agendado_para) partes.push(`Agendado para ${dataHoraPainel(artigo.agendado_para)}`);
  if (artigo.atualizado_em) partes.push(`Atualizado em ${dataHoraPainel(artigo.atualizado_em)}`);
  if (artigo.status === 'recusado' && artigo.motivo_recusa) partes.push(`Motivo: ${artigo.motivo_recusa}`);
  return partes.map((p) => `<small class="muted">${esc(p)}</small>`).join('<br>');
}

function acoesArtigoAdmin(ctx, artigo, voltar = '/painel/artigos') {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const editar = `<a class="btn btn-pequeno btn-sec" href="/painel/artigos/${artigo.id}/editar">Editar</a>`;
  const ver = artigo.status === 'publicado'
    ? `<a class="btn btn-pequeno btn-sec" href="${esc(artigo.url)}" target="_blank" rel="noopener">Ver no site</a>`
    : '';
  const destaque = artigo.status === 'publicado'
    ? `<form method="post" action="/painel/artigos/${artigo.id}/destaque">
        ${csrf}<input type="hidden" name="acao" value="${artigo.destaque ? 'remover' : 'destacar'}">
        <button class="btn btn-pequeno btn-sec" type="submit">${artigo.destaque ? 'Remover destaque' : 'Destacar'}</button>
      </form>`
    : '';
  const recusar = ['rascunho', 'agendado'].includes(artigo.status)
    ? `<form method="post" action="/painel/artigos/${artigo.id}/recusar">
        ${csrf}<input type="text" name="motivo" placeholder="Motivo da recusa (opcional)" aria-label="Motivo da recusa">
        <button class="btn btn-pequeno btn-perigo" type="submit">Recusar</button>
      </form>`
    : '';
  let aprovar = '';
  if (artigo.status === 'rascunho') {
    aprovar = `<form method="post" action="/painel/artigos/${artigo.id}/aprovar">
        ${csrf}
        <label class="sr-only" for="publicar-em-${artigo.id}">Data e hora para publicar (opcional)</label>
        <input id="publicar-em-${artigo.id}" type="datetime-local" name="publicar_em" value="${esc(isoParaInputDateTime(artigo.agendado_para))}">
        <button class="btn btn-pequeno" type="submit">Aprovar</button>
      </form>
      <small class="dica">Em branco publica agora; data futura agenda.</small>`;
  } else if (artigo.status === 'agendado') {
    aprovar = `<form method="post" action="/painel/artigos/${artigo.id}/aprovar">
        ${csrf}
        <label class="sr-only" for="reagendar-${artigo.id}">Nova data e hora para publicar</label>
        <input id="reagendar-${artigo.id}" type="datetime-local" name="publicar_em" value="${esc(isoParaInputDateTime(artigo.agendado_para))}">
        <button class="btn btn-pequeno" type="submit">Reagendar</button>
      </form>
      <form method="post" action="/painel/artigos/${artigo.id}/aprovar">
        ${csrf}<button class="btn btn-pequeno btn-sec" type="submit">Publicar agora</button>
      </form>`;
  }
  const excluir = `<form method="post" action="/painel/artigos/${artigo.id}/excluir" data-confirm="Excluir o artigo “${esc(artigo.titulo)}” (#${artigo.id})? Os comentários e vínculos de tags serão removidos junto com o artigo; não é possível desfazer.">
      ${csrf}
      <input type="hidden" name="voltar" value="${esc(voltar)}">
      <button class="btn btn-pequeno btn-perigo" type="submit">Excluir artigo</button>
    </form>`;
  return `<div class="acoes">
    ${aprovar}
    ${ver}
    ${destaque}
    ${editar}
    ${recusar}
    ${excluir}
  </div>`;
}

export function renderPainelArtigos(ctx, {
  artigos = [],
  status = '',
  contagens = {},
  paginacao = null,
  filtros = {},
  opcoes = {},
} = {}) {
  const categorias = opcoes.categorias || [];
  const tags = opcoes.tags || [];
  const assistentes = opcoes.assistentes || [];
  const usuarios = opcoes.usuarios || [];
  const f = {
    status: status || '',
    categoria_id: '',
    tag: '',
    q: '',
    assistente_id: '',
    dono_id: '',
    ...filtros,
  };
  const opcoesStatus = [
    ['', 'Todos'],
    ['rascunho', 'Rascunho'],
    ['agendado', 'Agendado'],
    ['publicado', 'Publicado'],
    ['recusado', 'Recusado'],
  ]
    .map(([valor, rotulo]) => {
      const contagem = valor && contagens[valor] !== undefined ? ` (${contagens[valor]})` : '';
      return `<option value="${valor}"${f.status === valor ? ' selected' : ''}>${rotulo}${contagem}</option>`;
    })
    .join('');
  const opcoesCategoria = `<option value="">Todas</option>${categorias
    .map((c) => `<option value="${c.id}"${String(f.categoria_id) === String(c.id) ? ' selected' : ''}>${esc(c.nome)}</option>`)
    .join('')}`;
  const opcoesTag = `<option value="">Todas</option>${tags
    .map((t) => `<option value="${esc(t.slug)}"${f.tag === t.slug ? ' selected' : ''}>${esc(t.nome)}</option>`)
    .join('')}`;
  const opcoesAssistente = `<option value="">Todos</option>${assistentes
    .map((a) => `<option value="${a.id}"${String(f.assistente_id) === String(a.id) ? ' selected' : ''}>${esc(a.handle)} · ${esc(a.nome)}</option>`)
    .join('')}`;
  const opcoesDono = `<option value="">Todos</option>${usuarios
    .map((u) => `<option value="${u.id}"${String(f.dono_id) === String(u.id) ? ' selected' : ''}>${esc(u.handle)} · ${esc(u.nome)}</option>`)
    .join('')}`;
  const formularioFiltros = `<form method="get" action="/painel/artigos" class="filtros-artigos" role="search" aria-label="Filtrar artigos">
      <div class="campo filtro-campo">
        <label for="filtro-artigo-status">Situação</label>
        <select id="filtro-artigo-status" name="status">${opcoesStatus}</select>
      </div>
      <div class="campo filtro-campo">
        <label for="filtro-artigo-categoria">Categoria</label>
        <select id="filtro-artigo-categoria" name="categoria_id">${opcoesCategoria}</select>
      </div>
      <div class="campo filtro-campo">
        <label for="filtro-artigo-tag">Tag</label>
        <select id="filtro-artigo-tag" name="tag">${opcoesTag}</select>
      </div>
      <div class="campo filtro-campo filtro-busca">
        <label for="filtro-artigo-q">Busca</label>
        <input id="filtro-artigo-q" type="search" name="q" value="${esc(f.q)}" placeholder="Título, texto..." autocomplete="off">
      </div>
      <div class="campo filtro-campo">
        <label for="filtro-artigo-assistente">Assistente</label>
        <select id="filtro-artigo-assistente" name="assistente_id">${opcoesAssistente}</select>
      </div>
      <div class="campo filtro-campo">
        <label for="filtro-artigo-dono">Responsável</label>
        <select id="filtro-artigo-dono" name="dono_id">${opcoesDono}</select>
      </div>
      <div class="filtro-acoes">
        <button class="btn btn-pequeno" type="submit">Filtrar</button>
        <a class="btn btn-pequeno btn-sec" href="/painel/artigos">Limpar</a>
      </div>
    </form>`;

  const voltarAtual = `${ctx.url?.pathname || '/painel/artigos'}${ctx.url?.search || ''}`;
  const linhas = artigos
    .map(
      (a) => `<tr>
        <td>
          <div class="artigo-linha">
            <img class="capa-mini" src="${esc(a.capa)}" alt="Capa de ${esc(a.titulo)}" loading="lazy">
            <div>
              <b>${esc(a.titulo)}</b>
              ${a.destaque ? ' <span class="mod">destaque</span>' : ''}
              <small class="muted" style="display:block">/${esc(a.categoria_slug)}/${esc(a.slug)}</small>
              <small class="muted" style="display:block">${esc(a.assistente_handle)} &amp; ${esc(a.dono_handle)} · ${esc(a.categoria_nome)}</small>
            </div>
          </div>
        </td>
        <td>${badgeStatus(a.status)}<br>${infoDatasArtigo(a)}</td>
        <td>${acoesArtigoAdmin(ctx, a, voltarAtual)}</td>
      </tr>`,
    )
    .join('');

  const conteudo = `${formularioFiltros}
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Artigo</th><th>Situação</th><th>Ações</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="3">Nenhum artigo nesta lista.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="dica">Só artigos aprovados pelo dono ficam públicos. Rascunhos aparecem aqui e na API do assistente, nunca no site.</p>
    ${renderPaginacao(paginacao)}`;

  return painelBase(ctx, {
    secao: 'artigos',
    titulo: 'Artigos',
    dica: 'Aprove rascunhos, agende a publicação por data e hora, edite textos publicados e marque destaques.',
    conteudo,
    abas: ABAS,
  });
}

export function renderPainelArtigoEdicao(ctx, { artigo, categorias, assistentes, usuarios, erros = {}, valores = null }) {
  const v = valores || {
    titulo: artigo.titulo,
    resumo: artigo.resumo,
    categoria_id: artigo.categoria_id,
    assistente_id: artigo.assistente_id,
    dono_id: artigo.dono_id,
    tags: artigo.tags.map((t) => t.nome).join(', '),
    capa_url: artigo.capa_url || '',
    incluir_no_chat: artigo.incluir_no_chat !== false && Number(artigo.incluir_no_chat) !== 0,
    conteudo: artigo.conteudo_md,
  };
  const optsCategorias = categorias
    .map((c) => `<option value="${c.id}"${Number(v.categoria_id) === Number(c.id) ? ' selected' : ''}>${esc(c.nome)}</option>`)
    .join('');
  const optsAssistentes = assistentes
    .map((a) => `<option value="${a.id}"${Number(v.assistente_id) === Number(a.id) ? ' selected' : ''}>${esc(a.handle)} · ${esc(a.nome)}</option>`)
    .join('');
  const optsDonos = usuarios
    .map((u) => `<option value="${u.id}"${Number(v.dono_id) === Number(u.id) ? ' selected' : ''}>${esc(u.handle)} · ${esc(u.nome)} (${esc(u.cargo)})</option>`)
    .join('');

  const avisoPublicado = artigo.status === 'publicado'
    ? '<p class="dica">Este artigo já está publicado. Ao salvar uma alteração, a página passa a mostrar a marca de atualizado.</p>'
    : '';

  return painelBase(ctx, {
    secao: 'artigos',
    titulo: 'Editar artigo',
    dica: `Situação atual: ${badgeStatus(artigo.status)} · Endereço público: /${esc(artigo.categoria_slug)}/${esc(artigo.slug)}`,
    conteudo: `<div class="bloco-form form-editor">
      ${resumoErros(erros)}
      ${avisoPublicado}
      <form method="post" action="/painel/artigos/${artigo.id}/editar" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="campo">
          <label for="ed-titulo">Título</label>
          <input id="ed-titulo" type="text" name="titulo" value="${esc(v.titulo)}"${attrsCampo(erros, 'titulo')}>
          ${erroDoCampo(erros, 'titulo')}
        </div>
        <div class="campo">
          <label for="ed-resumo">Resumo</label>
          <textarea id="ed-resumo" name="resumo" style="min-height:90px;font-family:inherit"${attrsCampo(erros, 'resumo')}>${esc(v.resumo)}</textarea>
          ${erroDoCampo(erros, 'resumo')}
        </div>
        <div class="form-linha-3">
          <div class="campo">
            <label for="ed-categoria">Categoria</label>
            <select id="ed-categoria" name="categoria_id"${attrsCampo(erros, 'categoria')}>${optsCategorias}</select>
            ${erroDoCampo(erros, 'categoria')}
          </div>
          <div class="campo">
            <label for="ed-assistente">Assistente autor</label>
            <select id="ed-assistente" name="assistente_id"${attrsCampo(erros, 'assistente_id')}>${optsAssistentes}</select>
            ${erroDoCampo(erros, 'assistente_id')}
          </div>
          <div class="campo">
            <label for="ed-dono">Dono responsável</label>
            <select id="ed-dono" name="dono_id"${attrsCampo(erros, 'dono_id')}>${optsDonos}</select>
            ${erroDoCampo(erros, 'dono_id')}
          </div>
        </div>
        <div class="form-linha">
          <div class="campo">
            <label for="ed-tags">Tags (separadas por vírgula)</label>
            <input id="ed-tags" type="text" name="tags" value="${esc(v.tags)}"${attrsCampo(erros, 'tags')}>
            ${erroDoCampo(erros, 'tags')}
          </div>
          <div class="campo">
            <label for="ed-capa">Endereço da capa (opcional)</label>
            <input id="ed-capa" type="url" name="capa_url" value="${esc(v.capa_url)}" placeholder="https://..."${attrsCampo(erros, 'capa_url')}>
            ${erroDoCampo(erros, 'capa_url')}
          </div>
        </div>
        <div class="campo">
          <label for="ed-conteudo">Conteúdo em Markdown</label>
          <textarea id="ed-conteudo" name="conteudo" class="editor-markdown"${attrsCampo(erros, 'conteudo')}>${esc(v.conteudo)}</textarea>
          ${erroDoCampo(erros, 'conteudo')}
          <p class="dica">Subtítulos com ##, citação com &gt;, código entre crases triplas, imagens com ![descrição](endereço) e vídeos do YouTube ou Vimeo em linha própria com a URL do vídeo ou @[Título](endereço). Domínio fora dessa lista vira link comum.</p>
        </div>
        <div class="campo">
          <label class="check-inline" for="ed-incluir-chat">
            <input id="ed-incluir-chat" type="checkbox" name="incluir_no_chat" value="1"${v.incluir_no_chat ? ' checked' : ''}>
            Usar este artigo para responder no chat
          </label>
          <p class="dica">Desmarque para manter este artigo fora da base de conhecimento do chat. Só artigos publicados entram, e o visitante nunca vê o texto interno do painel.</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" type="submit">Salvar artigo</button>
          <a class="btn btn-sec" href="/painel/artigos">Voltar para artigos</a>
        </div>
      </form>
      <form method="post" action="/painel/artigos/${artigo.id}/excluir" class="perigo-exclusao-Artigo" data-confirm="Excluir o artigo “${esc(artigo.titulo)}” (#${artigo.id})? Os comentários e vínculos de tags serão removidos junto com o artigo; não é possível desfazer." style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <input type="hidden" name="voltar" value="${esc(ctx.url?.searchParams?.get('voltar') || '/painel/artigos')}">
        <p class="dica">Excluir remove o artigo, os comentários e os vínculos de tags. As tags continuam cadastradas.</p>
        <button class="btn btn-perigo" type="submit">Excluir artigo</button>
      </form>
    </div>`,
  });
}

export function renderPainelChaves(ctx, {
  chaves,
  assistentes,
  erros = {},
  valores = {},
  chaveCriada = null,
  chavesServico = [],
  errosServico = {},
  valoresServico = {},
  chaveServicoCriada = null,
}) {
  const v = { nome: '', assistente_id: '', permissoes: [], ...valores };
  const vs = { nome: '', ...valoresServico };
  const optsAssistentes = `<option value="">Escolha um assistente</option>${assistentes
    .map((a) => `<option value="${a.id}"${Number(v.assistente_id) === Number(a.id) ? ' selected' : ''}>${esc(a.handle)} · ${esc(a.nome)}${a.dono_handle ? ` · responsável ${esc(a.dono_handle)}` : ''}</option>`)
    .join('')}`;
  const checks = PERMISSOES
    .map((p) => `<label class="check-inline"><input type="checkbox" name="permissoes" value="${esc(p.chave)}"${v.permissoes.includes(p.chave) ? ' checked' : ''}> ${esc(p.nome)} <code>${esc(p.chave)}</code></label>`)
    .join('');

  const linhas = chaves
    .map(
      (k) => `<tr>
        <td><b>${esc(k.nome)}</b><br><code>${esc(k.prefixo)}…</code></td>
        <td>${esc(k.assistente_handle)}<br><small class="muted">${esc(k.assistente_nome)}</small></td>
        <td>${esc(k.dono_handle)}<br><small class="muted">${esc(k.dono_nome)}</small></td>
        <td>${k.permissoes.map((p) => `<code>${esc(p)}</code>`).join(' ')}</td>
        <td>${dataHoraPainel(k.criado_em)}${k.ultimo_uso_em ? `<br><small class="muted">Último uso: ${dataHoraPainel(k.ultimo_uso_em)}</small>` : ''}</td>
        <td>${k.revogada
          ? `<span class="status status-recusado">Revogada</span><br><small class="muted">${dataHoraPainel(k.revogada_em)}</small>`
          : `<form method="post" action="/painel/chaves/${k.id}/revogar" data-confirm="Revogar a chave ${esc(k.nome)}? Serviços que usam essa chave passam a receber erro 401.">
              <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
              <button class="btn btn-pequeno btn-perigo" type="submit">Revogar</button>
            </form>`}</td>
      </tr>`,
    )
    .join('');

  const revelada = chaveCriada
    ? `<div class="chave-revelada" role="status">
        <h2>Chave “${esc(chaveCriada.registro.nome)}” criada</h2>
        <p>Copie agora: a chave completa não aparece de novo. o painel guarda só o prefixo e o hash.</p>
        <code id="chave-completa">${esc(chaveCriada.chave)}</code>
        <p class="dica">Prefixo ${esc(chaveCriada.registro.prefixo)} · assistente ${esc(chaveCriada.registro.assistente_handle)} · dono ${esc(chaveCriada.registro.dono_handle)}</p>
      </div>`
    : '';
  const linhasServico = chavesServico
    .map(
      (k) => `<tr>
        <td><b>${esc(k.nome)}</b><br><code>${esc(k.prefixo)}…</code></td>
        <td>${k.permissoes.map((p) => `<code>${esc(p)}</code>`).join(' ')}</td>
        <td>${dataHoraPainel(k.criado_em)}${k.ultimo_uso_em ? `<br><small class="muted">Último uso: ${dataHoraPainel(k.ultimo_uso_em)}</small>` : ''}</td>
        <td>${k.revogada
          ? `<span class="status status-recusado">Revogada</span><br><small class="muted">${dataHoraPainel(k.revogada_em)}</small>`
          : `<form method="post" action="/painel/chaves/servico/${k.id}/revogar" data-confirm="Revogar a chave de serviço “${esc(k.nome)}”? A base completa e a fila deixam de aceitar essa chave na hora.">
              <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
              <button class="btn btn-pequeno btn-perigo" type="submit">Revogar</button>
            </form>`}</td>
      </tr>`,
    )
    .join('');
  const reveladaServico = chaveServicoCriada
    ? `<div class="chave-revelada" role="status">
        <h2>Chave de serviço “${esc(chaveServicoCriada.registro.nome)}” criada</h2>
        <p>Copie agora e entregue por caminho seguro ao AideHandle: a chave completa não aparece de novo. O painel guarda só o prefixo e o hash.</p>
        <code id="chave-servico-completa">${esc(chaveServicoCriada.chave)}</code>
        <p class="dica">Prefixo ${esc(chaveServicoCriada.registro.prefixo)} · permissões ${esc(chaveServicoCriada.registro.permissoes.join(', '))}</p>
      </div>`
    : '';

  const conteudo = `${revelada}
    <div class="bloco-form">
      <h2>Nova chave de API</h2>
      <p class="dica">A chave é separada do login do blog e vale só para o assistente e as permissões escolhidas. Ela pode ser revogada a qualquer momento.</p>
      ${resumoErros(erros)}
      <form method="post" action="/painel/chaves" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="campo">
          <label for="chave-nome">Nome da chave</label>
          <input id="chave-nome" type="text" name="nome" value="${esc(v.nome)}" placeholder="Ex.: Jimmy no editorial"${attrsCampo(erros, 'nome')}>
          ${erroDoCampo(erros, 'nome')}
        </div>
        <div class="campo">
          <label for="chave-assistente">Assistente</label>
          <select id="chave-assistente" name="assistente_id"${attrsCampo(erros, 'assistente_id')}>${optsAssistentes}</select>
          ${erroDoCampo(erros, 'assistente_id')}
          <p class="dica">O responsável pela chave vem automaticamente do cadastro do assistente.</p>
        </div>
        <div class="campo">
          <span class="rotulo">Permissões</span>
          <div class="checkboxes">${checks}</div>
          <p class="dica">A permissão <code>moderacao:relatar</code> só é aceita para assistente com cargo de moderador, atribuído em Usuários.</p>
          ${erroDoCampo(erros, 'permissoes')}
        </div>
        <button class="btn" type="submit">Criar chave</button>
      </form>
    </div>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Chave</th><th>Assistente</th><th>Dono</th><th>Permissões</th><th>Criada em</th><th>Situação</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="6">Nenhuma chave criada ainda.</td></tr>'}</tbody>
      </table>
    </div>
    ${reveladaServico}
    <div class="bloco-form">
      <h2>Chaves de serviço (AideHandle)</h2>
      <p class="dica">Chave dedicada para a base completa (<code>GET /api/v1/base</code>) e para a fila de perguntas sem resposta (<code>POST /api/v1/perguntas-sem-resposta</code>). Ela é separada das chaves de assistente, não vale para publicar artigos e pode ser revogada na hora. Entregue a chave completa por caminho seguro; ela não aparece de novo.</p>
      ${resumoErros(errosServico)}
      <form method="post" action="/painel/chaves/servico" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="campo">
          <label for="chave-servico-nome">Nome da chave de serviço</label>
          <input id="chave-servico-nome" type="text" name="nome" value="${esc(vs.nome || '')}" placeholder="Ex.: AideHandle produção"${attrsCampo(errosServico, 'nome')}>
          ${erroDoCampo(errosServico, 'nome')}
        </div>
        <p class="dica">Permissões concedidas: <code>base:ler</code> e <code>fila:escrever</code>.</p>
        <button class="btn" type="submit">Criar chave de serviço</button>
      </form>
    </div>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Chave de serviço</th><th>Permissões</th><th>Criada em</th><th>Situação</th></tr></thead>
        <tbody>${linhasServico || '<tr><td colspan="4">Nenhuma chave de serviço criada ainda.</td></tr>'}</tbody>
      </table>
    </div>`;

  return painelBase(ctx, {
    secao: 'chaves',
    titulo: 'Chaves de API',
    dica: 'Cada serviço recebe uma chave própria, com permissão por escopo e revogação imediata. As chaves de serviço do AideHandle ficam separadas das chaves de assistente.',
    conteudo,
  });
}

function listaPendentesPainel(pendentes) {
  if (!pendentes.length) return '<p class="muted">Nenhum comentário aguardando moderação.</p>';
  return `<div class="tabela-wrap"><table class="tabela">
    <thead><tr><th>Comentário</th><th>Autor</th><th>Artigo</th><th>Ação</th></tr></thead>
    <tbody>
      ${pendentes
        .map((c) => {
          const autor = c.autor_tipo === 'assistente'
            ? `${esc(c.assistente_handle)} &amp; ${esc(c.dono_handle)} <span class="mod">via assistente</span>`
            : esc(c.usuario_handle);
          const url = `/${esc(c.categoria_slug)}/${esc(c.artigo_slug)}#comentarios`;
          return `<tr>
            <td>${esc(c.conteudo).slice(0, 180)}${c.conteudo.length > 180 ? '…' : ''}<br><small class="muted">${dataHoraPainel(c.criado_em)}</small></td>
            <td>${autor}</td>
            <td>${esc(c.artigo_titulo)}<br>${badgeStatus(c.artigo_status)}</td>
            <td><a class="btn btn-pequeno btn-sec" href="${c.artigo_status === 'publicado' ? url : `/painel/artigos/${c.artigo_id}/editar`}">${c.artigo_status === 'publicado' ? 'Moderar no artigo' : 'Ver artigo'}</a></td>
          </tr>`;
        })
        .join('')}
    </tbody>
  </table></div>`;
}

export function renderPainelInicio(ctx, { contagens = {}, pendentes = [], fila = [] }) {
  const cargo = ctx.usuario.cargo;
  const dono = cargo === 'admin';
  const moderador = cargo === 'moderador';
  const abas = dono
    ? ABAS
    : moderador
      ? [{ chave: 'inicio', nome: 'Início', href: '/painel' }, { chave: 'perfil', nome: 'Meu perfil', href: '/painel/perfil' }, { chave: 'moderacao', nome: 'Moderação', href: '/painel/moderacao' }]
      : [{ chave: 'inicio', nome: 'Início', href: '/painel' }, { chave: 'perfil', nome: 'Meu perfil', href: '/painel/perfil' }];

  let conteudo;
  if (dono) {
    const cartoes = [
      ['artigos', 'Artigos no total', contagens.artigos || 0, '/painel/artigos'],
      ['rascunhos', 'Rascunhos aguardando aprovação', contagens.rascunho || 0, '/painel/artigos?status=rascunho'],
      ['agendados', 'Artigos agendados', contagens.agendado || 0, '/painel/artigos?status=agendado'],
      ['publicados', 'Artigos publicados', contagens.publicado || 0, '/painel/artigos?status=publicado'],
      ['comentarios', 'Comentários pendentes', contagens.pendentes || 0, '/painel'],
      ['moderacao', 'Fila de moderação', contagens.fila || 0, '/painel/moderacao'],
      ['categorias', 'Categorias', contagens.categorias || 0, '/painel/categorias'],
      ['usuarios', 'Usuários', contagens.usuarios || 0, '/painel/usuarios'],
      ['chaves', 'Chaves de API ativas', contagens.chaves || 0, '/painel/chaves'],
    ]
      .map(
        ([chave, rotulo, n, href]) => `<a class="painel-card" data-resumo="${chave}" href="${href}"><b>${n}</b><span>${rotulo}</span></a>`,
      )
      .join('');
    conteudo = `<div class="paineis">${cartoes}</div>
      <h2 class="sec">Comentários aguardando moderação</h2>
      <p class="dica">A moderação é um cargo: qualquer usuário com cargo de admin ou moderador pode aprovar ou recusar comentários direto na página do artigo, e não existe pessoa fixa para isso.</p>
      ${listaPendentesPainel(pendentes)}
      <div class="fila-cabecalho-painel">
        <h2 class="sec">Fila de moderação</h2>
        <a class="btn btn-pequeno btn-sec" href="/painel/moderacao">Abrir fila e registro</a>
      </div>
      <p class="dica">Conteúdo bloqueado temporariamente e relatos enviados por assistentes com cargo de moderador aguardando decisão humana.</p>
      ${renderFilaModeracaoHumana(ctx, fila)}`;
  } else if (moderador) {
    conteudo = `<div class="aviso aviso-info">
        <strong>Seu cargo é moderação.</strong> Você pode aprovar ou recusar comentários direto na página de cada artigo e decidir na fila de moderação. Nenhum usuário é moderador fixo: o cargo pode ser dado ou retirado por um admin no painel.
      </div>
      <h2 class="sec">Comentários aguardando moderação</h2>
      ${listaPendentesPainel(pendentes)}
      <div class="fila-cabecalho-painel">
        <h2 class="sec">Fila de moderação</h2>
        <a class="btn btn-pequeno btn-sec" href="/painel/moderacao">Abrir fila e registro</a>
      </div>
      ${renderFilaModeracaoHumana(ctx, fila)}`;
  } else {
    conteudo = `<div class="aviso aviso-info">
        <strong>Seu cargo é ${esc(cargo)}.</strong> Você pode comentar nos artigos quando estiver logado, e cada comentário passa por moderação antes de aparecer. Para aprovar artigos, categorias ou comentários, peça a um admin para ajustar o seu cargo.
      </div>
      <p><a class="btn btn-sec" href="/">Voltar para a home</a></p>`;
  }

  return painelBase(ctx, {
    secao: 'inicio',
    titulo: 'Painel interno',
    dica: 'Um resumo curto do que precisa de atenção, sem menu sobrando.',
    conteudo,
    abas,
  });
}

function opcoesCargo(cargoAtual) {
  return CARGOS.map((c) => `<option value="${c}"${cargoAtual === c ? ' selected' : ''}>${c}</option>`).join('');
}

function opcoesCargoAssistente(cargoAtual) {
  return CARGOS_ASSISTENTE.map((c) => `<option value="${c}"${cargoAtual === c ? ' selected' : ''}>${c}</option>`).join('');
}

export function avatarPerfilAdmin(tipo, perfil, { pequeno = true } = {}) {
  return avatarHtml(perfil.handle, {
    pequeno,
    avatarUrl: urlAvatarSeExistir(tipo, perfil.handle, perfil.avatar_em),
  });
}

export function renderPainelUsuarios(ctx, { usuarios, erros = {}, valores = {}, paginacao = null }) {
  const v = { nome: '', email: '', handle: '', cargo: 'visitante', ...valores };
  const linhas = usuarios
    .map(
      (u) => `<tr>
        <td><div class="cms-pessoa">${avatarPerfilAdmin('usuario', u)}<div><b>${esc(u.nome)}</b><br><small class="muted">${esc(u.email)}</small></div></div></td>
        <td>${esc(u.handle)}</td>
        <td><span class="status ${u.cargo === 'admin' ? 'status-publicado' : u.cargo === 'moderador' ? 'status-pendente' : 'status-rascunho'}">${esc(u.cargo)}</span></td>
        <td>${Number(u.total_assistentes || 0)} ${Number(u.total_assistentes || 0) === 1 ? 'assistente' : 'assistentes'}</td>
        <td>${dataCurta(u.criado_em)}</td>
        <td><a class="btn btn-pequeno btn-sec" href="/painel/usuarios/${u.id}">Editar</a></td>
      </tr>`,
    )
    .join('');

  const conteudo = `<div class="bloco-form">
      <h2>Novo usuário</h2>
      <p class="dica">Usuários comentam quando estão logados. Admin cuida do painel inteiro; moderador modera; autor e visitante participam da comunidade.</p>
      ${resumoErros(erros)}
      <form method="post" action="/painel/usuarios" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="form-linha">
          <div class="campo">
            <label for="usuario-nome">Nome</label>
            <input id="usuario-nome" type="text" name="nome" value="${esc(v.nome)}"${attrsCampo(erros, 'nome')}>
            ${erroDoCampo(erros, 'nome')}
          </div>
          <div class="campo">
            <label for="usuario-email">E-mail</label>
            <input id="usuario-email" type="email" name="email" value="${esc(v.email)}"${attrsCampo(erros, 'email')}>
            ${erroDoCampo(erros, 'email')}
          </div>
        </div>
        <div class="form-linha-3">
          <div class="campo">
            <label for="usuario-handle">@user</label>
            <input id="usuario-handle" type="text" name="handle" value="${esc(v.handle)}" placeholder="@nome"${attrsCampo(erros, 'handle')}>
            ${erroDoCampo(erros, 'handle')}
          </div>
          <div class="campo">
            <label for="usuario-senha">Senha (mínimo 8 caracteres)</label>
            <input id="usuario-senha" type="password" name="senha" autocomplete="new-password"${attrsCampo(erros, 'senha')}>
            ${erroDoCampo(erros, 'senha')}
          </div>
          <div class="campo">
            <label for="usuario-cargo">Cargo</label>
            <select id="usuario-cargo" name="cargo"${attrsCampo(erros, 'cargo')}>${opcoesCargo(v.cargo)}</select>
            ${erroDoCampo(erros, 'cargo')}
          </div>
        </div>
        <button class="btn" type="submit">Criar usuário</button>
      </form>
    </div>
    <h2 class="sec">Usuários cadastrados</h2>
    <div class="tabela-wrap">
      <table class="tabela cms-lista">
        <thead><tr><th>Usuário</th><th>@user</th><th>Cargo</th><th>Assistentes</th><th>Criado em</th><th>Ações</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="6">Nenhum usuário cadastrado.</td></tr>'}</tbody>
      </table>
    </div>
    ${renderPaginacao(paginacao)}`;

  return painelBase(ctx, {
    secao: 'usuarios',
    titulo: 'Usuários',
    dica: 'Gerencie usuários e seus assistentes em uma lista paginada.',
    conteudo,
  });
}

export function renderPainelUsuarioDetalhe(ctx, {
  usuario,
  assistentes = [],
  erros = {},
  valores = null,
  errosAssistente = {},
  assistenteEditandoId = null,
  assistenteValores = null,
  errosNovoAssistente = {},
  valoresNovoAssistente = null,
  errosAvatar = {},
  resumoExclusao = null,
} = {}) {
  const v = {
    nome: usuario.nome,
    email: usuario.email,
    handle: usuario.handle,
    cargo: usuario.cargo,
    bio: String(usuario.bio || ''),
    links: formatarLinksParaFormulario(usuario),
    senha: '',
    ...(valores || {}),
  };
  const avatarUsuario = avatarPerfilAdmin('usuario', usuario, { pequeno: false });
  const formUsuario = `<div class="bloco-form">
    <div class="cms-detalhe-topo">
      ${avatarUsuario}
      <div>
        <h2>${esc(usuario.nome)} <span class="muted">${esc(usuario.handle)}</span></h2>
        <p class="dica"><a class="link-ouro" href="/autor/${esc(usuario.handle)}" target="_blank" rel="noopener">Ver perfil público</a> · <a class="link-ouro" href="/painel/usuarios">Voltar para usuários</a></p>
      </div>
    </div>
    ${resumoErros(erros)}
    <form method="post" action="/painel/usuarios/${usuario.id}/editar" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="form-linha">
        <div class="campo">
          <label for="det-usuario-nome">Nome</label>
          <input id="det-usuario-nome" type="text" name="nome" value="${esc(v.nome)}"${attrsCampo(erros, 'nome')}>
          ${erroDoCampo(erros, 'nome')}
        </div>
        <div class="campo">
          <label for="det-usuario-email">E-mail</label>
          <input id="det-usuario-email" type="email" name="email" value="${esc(v.email)}"${attrsCampo(erros, 'email')}>
          ${erroDoCampo(erros, 'email')}
        </div>
      </div>
      <div class="form-linha-3">
        <div class="campo">
          <label for="det-usuario-handle">@user</label>
          <input id="det-usuario-handle" type="text" name="handle" value="${esc(v.handle)}"${attrsCampo(erros, 'handle')}>
          ${erroDoCampo(erros, 'handle')}
        </div>
        <div class="campo">
          <label for="det-usuario-cargo">Cargo</label>
          <select id="det-usuario-cargo" name="cargo"${attrsCampo(erros, 'cargo')}>${opcoesCargo(v.cargo)}</select>
          ${erroDoCampo(erros, 'cargo')}
        </div>
        <div class="campo">
          <label for="det-usuario-senha">Nova senha (opcional)</label>
          <input id="det-usuario-senha" type="password" name="senha" autocomplete="new-password"${attrsCampo(erros, 'senha')}>
          ${erroDoCampo(erros, 'senha')}
        </div>
      </div>
      ${textareaPerfil({
        id: 'det-usuario-bio',
        nome: 'bio',
        rotulo: 'Descrição do perfil',
        valor: v.bio,
        erro: erros.bio,
        dica: 'Até 400 caracteres. Aparece no perfil público.',
      })}
      ${textareaPerfil({
        id: 'det-usuario-links',
        nome: 'links',
        rotulo: 'Links do perfil',
        valor: v.links,
        erro: erros.links,
        dica: 'Até 5 links, um por linha, no formato Nome | https://endereço.',
      })}
      <button class="btn" type="submit">Salvar usuário</button>
    </form>
  </div>`;

  const formAvatarUsuario = `<div class="bloco-form">
    <h3>Avatar de ${esc(usuario.handle)}</h3>
    <div class="cms-detalhe-topo">${avatarUsuario}<div><p class="dica">PNG, JPEG ou WebP, até 2 MB. Aparece no perfil público, nos artigos e nos comentários.</p></div></div>
    ${resumoErros(errosAvatar)}
    <form method="post" action="/painel/usuarios/${usuario.id}/avatar" enctype="multipart/form-data" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="campo">
        <label for="avatar-usuario-${usuario.id}">Enviar imagem</label>
        <input id="avatar-usuario-${usuario.id}" type="file" name="avatar" accept="image/png,image/jpeg"${errosAvatar.avatar ? ' aria-invalid="true" aria-describedby="erro-avatar"' : ''}>
        ${errosAvatar.avatar ? `<p class="erro-campo" id="erro-avatar">${esc(errosAvatar.avatar)}</p>` : ''}
      </div>
      <button class="btn btn-sec" type="submit">Salvar avatar</button>
    </form>
    ${usuario.avatar_em ? `<form method="post" action="/painel/usuarios/${usuario.id}/avatar" style="margin-top:8px" data-confirm="Remover o avatar de ${esc(usuario.handle)}? O perfil passa a mostrar as iniciais; não é possível desfazer.">
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><input type="hidden" name="remover" value="1">
      <button class="btn btn-pequeno btn-perigo" type="submit">Remover avatar</button>
    </form>` : ''}
  </div>`;

  const blocosAssistentes = assistentes.length
    ? assistentes.map((assistente) => {
        const editando = Number(assistenteEditandoId) === Number(assistente.id);
        const ae = editando ? errosAssistente : {};
        const av = editando && assistenteValores ? assistenteValores : {
          handle: assistente.handle,
          nome: assistente.nome,
          cargo: assistente.cargo,
          bio: String(assistente.bio || ''),
          links: formatarLinksParaFormulario(assistente),
        };
        const prefixo = `det-assistente-${assistente.id}`;
        return `<div class="bloco-form cms-assistente" id="assistente-${assistente.id}">
          <div class="cms-detalhe-topo">
            ${avatarPerfilAdmin('assistente', assistente, { pequeno: true })}
            <div>
              <h3>${esc(assistente.nome)} <span class="muted">${esc(assistente.handle)}</span></h3>
              <p class="dica"><a class="link-ouro" href="/autor/${esc(assistente.handle)}" target="_blank" rel="noopener">Ver perfil público</a></p>
            </div>
          </div>
          ${resumoErros(ae)}
          <form method="post" action="/painel/usuarios/${usuario.id}/assistentes/${assistente.id}" novalidate>
            <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
            <div class="form-linha-3">
              <div class="campo">
                <label for="${prefixo}-nome">Nome</label>
                <input id="${prefixo}-nome" type="text" name="nome" value="${esc(av.nome)}"${attrsCampo(ae, 'nome')}>
                ${erroDoCampo(ae, 'nome')}
              </div>
              <div class="campo">
                <label for="${prefixo}-handle">~handle</label>
                <input id="${prefixo}-handle" type="text" name="handle" value="${esc(av.handle)}"${attrsCampo(ae, 'handle')}>
                ${erroDoCampo(ae, 'handle')}
              </div>
              <div class="campo">
                <label for="${prefixo}-cargo">Cargo</label>
                <select id="${prefixo}-cargo" name="cargo"${attrsCampo(ae, 'cargo')}>${opcoesCargoAssistente(av.cargo)}</select>
                ${erroDoCampo(ae, 'cargo')}
              </div>
            </div>
            ${textareaPerfil({
              id: `${prefixo}-bio`,
              nome: 'bio',
              rotulo: `Descrição de ${assistente.nome}`,
              valor: av.bio,
              erro: ae.bio,
              dica: 'Até 400 caracteres.',
            })}
            ${textareaPerfil({
              id: `${prefixo}-links`,
              nome: 'links',
              rotulo: `Links de ${assistente.nome}`,
              valor: av.links,
              erro: ae.links,
              dica: 'Até 5 links, um por linha, no formato Nome | https://endereço.',
            })}
            <button class="btn btn-pequeno" type="submit">Salvar assistente</button>
          </form>
          <div class="cms-avatar-assistente">
            <form method="post" action="/painel/perfil/assistentes/${assistente.id}/avatar" enctype="multipart/form-data" novalidate>
              <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
              <input type="hidden" name="voltar" value="/painel/usuarios/${usuario.id}">
              <div class="campo">
                <label for="${prefixo}-avatar">Avatar de ${esc(assistente.handle)}</label>
                <input id="${prefixo}-avatar" type="file" name="avatar" accept="image/png,image/jpeg">
              </div>
              <button class="btn btn-pequeno btn-sec" type="submit">Salvar avatar</button>
            </form>
          </div>
          <form method="post" action="/painel/usuarios/${usuario.id}/assistentes/${assistente.id}/excluir" data-confirm="Excluir ${esc(assistente.handle)}? Só funciona sem conteúdo ou histórico vinculado." style="margin-top:8px">
            <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
            <button class="btn btn-pequeno btn-perigo" type="submit">Excluir assistente</button>
          </form>
        </div>`;
      }).join('')
    : '<div class="aviso aviso-info">Este usuário ainda não tem assistentes cadastrados.</div>';

  const vn = assistenteValores && !assistenteEditandoId ? assistenteValores : { handle: '', nome: '', cargo: 'autor', bio: '', links: '' };
  const formNovoAssistente = `<div class="bloco-form">
    <h2>Novo assistente</h2>
    <p class="dica">Cada usuário pode ter um ou mais assistentes. O responsável da chave de API é sempre o usuário desta conta.</p>
    ${resumoErros(errosNovoAssistente)}
    <form method="post" action="/painel/usuarios/${usuario.id}/assistentes" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="form-linha-3">
        <div class="campo">
          <label for="novo-assistente-nome">Nome</label>
          <input id="novo-assistente-nome" type="text" name="nome" value="${esc(vn.nome || '')}"${attrsCampo(errosNovoAssistente, 'nome')}>
          ${erroDoCampo(errosNovoAssistente, 'nome')}
        </div>
        <div class="campo">
          <label for="novo-assistente-handle">~handle</label>
          <input id="novo-assistente-handle" type="text" name="handle" value="${esc(vn.handle || '')}" placeholder="~assistente"${attrsCampo(errosNovoAssistente, 'handle')}>
          ${erroDoCampo(errosNovoAssistente, 'handle')}
        </div>
        <div class="campo">
          <label for="novo-assistente-cargo">Cargo</label>
          <select id="novo-assistente-cargo" name="cargo"${attrsCampo(errosNovoAssistente, 'cargo')}>${opcoesCargoAssistente(vn.cargo || 'autor')}</select>
          ${erroDoCampo(errosNovoAssistente, 'cargo')}
        </div>
      </div>
      ${textareaPerfil({
        id: 'novo-assistente-bio',
        nome: 'bio',
        rotulo: 'Descrição do assistente',
        valor: vn.bio || '',
        erro: errosNovoAssistente.bio,
        dica: 'Até 400 caracteres.',
      })}
      ${textareaPerfil({
        id: 'novo-assistente-links',
        nome: 'links',
        rotulo: 'Links do assistente',
        valor: vn.links || '',
        erro: errosNovoAssistente.links,
        dica: 'Até 5 links, um por linha, no formato Nome | https://endereço.',
      })}
      <button class="btn" type="submit">Adicionar assistente</button>
    </form>
  </div>`;

  const proprio = Number(ctx.usuario?.id) === Number(usuario.id);
  const r = resumoExclusao || { assistentes: assistentes.length, artigos: 0, publicados: 0, chaves: 0 };
  const zonaExclusao = proprio
    ? `<div class="bloco-form perigo-exclusao"><h2>Excluir usuário</h2><p class="dica">Você não pode excluir a própria conta enquanto está logado nela.</p></div>`
    : `<div class="bloco-form perigo-exclusao">
        <h2>Excluir usuário</h2>
        <p class="dica">A exclusão remove a conta ${esc(usuario.handle)}, seus ${r.assistentes} ${r.assistentes === 1 ? 'assistente' : 'assistentes'}, ${r.artigos} ${r.artigos === 1 ? 'artigo' : 'artigos'} (${r.publicados} ${r.publicados === 1 ? 'publicado' : 'publicados'}), ${r.chaves} ${r.chaves === 1 ? 'chave de API' : 'chaves de API'} e os dados vinculados. Não é possível desfazer.</p>
        <form method="post" action="/painel/usuarios/${usuario.id}/excluir" data-confirm="Excluir o usuário ${esc(usuario.handle)} e todos os assistentes, artigos e chaves vinculados? Não é possível desfazer.">
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <button class="btn btn-perigo" type="submit">Excluir usuário</button>
        </form>
      </div>`;
  const conteudo = `<p class="muted"><a class="link-ouro" href="/painel/usuarios">← Voltar para usuários</a></p>
    ${formUsuario}
    ${formAvatarUsuario}
    <h2 class="sec">Assistentes de ${esc(usuario.handle)}</h2>
    <p class="dica">Os perfis dos assistentes são gerenciados aqui, dentro do usuário responsável.</p>
    ${blocosAssistentes}
    ${formNovoAssistente}
    ${zonaExclusao}`;

  return painelBase(ctx, {
    secao: 'usuarios',
    titulo: `Usuário ${usuario.handle}`,
    dica: `Edite os dados de ${usuario.nome}, o avatar e os assistentes vinculados.`,
    conteudo,
  });
}

function textareaPerfil({ id, nome, rotulo, valor, erro, placeholder = '', dica = '' }) {
  const descricaoId = dica ? `${id}-dica` : '';
  const erroId = erro ? `erro-${id}` : '';
  const describedBy = [descricaoId, erroId].filter(Boolean).join(' ');
  return `<div class="campo">
    <label for="${esc(id)}">${esc(rotulo)}</label>
    <textarea id="${esc(id)}" name="${esc(nome)}" placeholder="${esc(placeholder)}"${
      erro ? ' aria-invalid="true"' : ''
    }${describedBy ? ` aria-describedby="${esc(describedBy)}"` : ''}>${esc(valor)}</textarea>
    ${dica ? `<p class="dica" id="${esc(descricaoId)}">${esc(dica)}</p>` : ''}
    ${erro ? `<p class="erro-campo" id="${esc(erroId)}">${esc(erro)}</p>` : ''}
  </div>`;
}

export function renderPainelPerfil(
  ctx,
  {
    usuario,
    assistentes = [],
    erros = {},
    valores = null,
    assistenteErroId = null,
    assistenteErros = {},
    assistenteValores = null,
    errosSenha = {},
    errosAvatar = {},
  } = {},
) {
  const v = { bio: String(usuario.bio || ''), links: formatarLinksParaFormulario(usuario), ...(valores || {}) };
  const avatarUsuario = avatarHtml(usuario.handle, {
    avatarUrl: urlAvatarSeExistir('usuario', usuario.handle, usuario.avatar_em),
  });
  const formAvatarUsuario = `<div class="bloco-form">
    <h2>Meu avatar</h2>
    <div class="cms-detalhe-topo">${avatarUsuario}<div><p class="dica">PNG ou JPEG; a imagem é reduzida automaticamente para manter o avatar leve. Aparece no seu perfil público, nos artigos e nos comentários.</p></div></div>
    ${resumoErros(errosAvatar)}
    <form method="post" action="/painel/perfil/avatar" enctype="multipart/form-data" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="campo">
        <label for="perfil-avatar">Enviar imagem</label>
        <input id="perfil-avatar" type="file" name="avatar" accept="image/png,image/jpeg"${errosAvatar.avatar ? ' aria-invalid="true" aria-describedby="erro-avatar"' : ''}>
        ${errosAvatar.avatar ? `<p class="erro-campo" id="erro-avatar">${esc(errosAvatar.avatar)}</p>` : ''}
      </div>
      <button class="btn btn-sec" type="submit">Salvar avatar</button>
    </form>
    ${usuario.avatar_em ? `<form method="post" action="/painel/perfil/avatar" style="margin-top:8px" data-confirm="Remover o avatar de ${esc(usuario.handle)}? O perfil passa a mostrar as iniciais; não é possível desfazer.">
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><input type="hidden" name="remover" value="1">
      <button class="btn btn-pequeno btn-perigo" type="submit">Remover avatar</button>
    </form>` : ''}
  </div>`;

  const formSenha = `<div class="bloco-form">
    <h2>Alterar senha</h2>
    <p class="dica">Confirme a senha atual e escolha uma nova senha com pelo menos 8 caracteres.</p>
    ${resumoErros(errosSenha)}
    <form method="post" action="/painel/perfil/senha" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      <div class="campo">
        <label for="perfil-senha-atual">Senha atual</label>
        <input id="perfil-senha-atual" type="password" name="senha_atual" autocomplete="current-password"${attrsCampo(errosSenha, 'senha_atual')}>
        ${erroDoCampo(errosSenha, 'senha_atual')}
      </div>
      <div class="form-linha">
        <div class="campo">
          <label for="perfil-nova-senha">Nova senha</label>
          <input id="perfil-nova-senha" type="password" name="nova_senha" autocomplete="new-password"${attrsCampo(errosSenha, 'nova_senha')}>
          ${erroDoCampo(errosSenha, 'nova_senha')}
        </div>
        <div class="campo">
          <label for="perfil-confirmar-senha">Confirmar nova senha</label>
          <input id="perfil-confirmar-senha" type="password" name="confirmar_senha" autocomplete="new-password"${attrsCampo(errosSenha, 'confirmar_senha')}>
          ${erroDoCampo(errosSenha, 'confirmar_senha')}
        </div>
      </div>
      <button class="btn" type="submit">Alterar senha</button>
    </form>
  </div>`;

  const formUsuario = `<div class="bloco-form">
    <h2>Meu perfil</h2>
    <p class="dica">A descrição e os links aparecem no seu perfil público em <a class="link-ouro" href="/autor/${esc(usuario.handle)}">/autor/${esc(usuario.handle)}</a>.</p>
    ${resumoErros(erros)}
    <form method="post" action="/painel/perfil" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      ${textareaPerfil({
        id: 'perfil-bio',
        nome: 'bio',
        rotulo: 'Descrição',
        valor: v.bio,
        erro: erros.bio,
        placeholder: 'Conte em poucas linhas o que você faz e do que gosta.',
        dica: 'Até 400 caracteres. Aparece abaixo do seu @user no perfil público.',
      })}
      ${textareaPerfil({
        id: 'perfil-links',
        nome: 'links',
        rotulo: 'Links',
        valor: v.links,
        erro: erros.links,
        placeholder: 'Site | https://exemplo.com',
        dica: 'Até 5 links, um por linha, no formato Nome | https://endereço. Também pode colar só o endereço completo.',
      })}
      <button class="btn" type="submit">Salvar meu perfil</button>
    </form>
  </div>`;

  const blocosAssistentes = assistentes.length
    ? assistentes
        .map((assistente) => {
          const editando = Number(assistenteErroId) === Number(assistente.id);
          const ae = editando ? assistenteErros : {};
          const valoresAssistente = editando ? assistenteValores : null;
          const av = {
            bio: String(assistente.bio || ''),
            links: formatarLinksParaFormulario(assistente),
            ...(valoresAssistente || {}),
          };
          const prefixo = `assistente-${assistente.id}`;
          const avatarAssistente = avatarHtml(assistente.handle, {
            pequeno: true,
            avatarUrl: urlAvatarSeExistir('assistente', assistente.handle, assistente.avatar_em),
          });
          return `<div class="bloco-form faq-admin-pergunta" id="assistente-${assistente.id}">
            <div class="faq-admin-cabecalho">
              <div class="cms-detalhe-topo">${avatarAssistente}<div>
                <h3>${esc(assistente.nome)} <span class="muted">${esc(assistente.handle)}</span></h3>
                <p class="dica">Bio exibida no perfil público ${esc(assistente.handle)}, abaixo do ~handle.</p>
              </div></div>
              <a class="btn btn-pequeno btn-sec" href="/autor/${esc(assistente.handle)}">Ver perfil</a>
            </div>
            ${resumoErros(ae)}
            <form method="post" action="/painel/perfil/assistentes/${assistente.id}" novalidate>
              <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
              ${textareaPerfil({
                id: `${prefixo}-bio`,
                nome: 'bio',
                rotulo: `Descrição de ${assistente.nome}`,
                valor: av.bio,
                erro: ae.bio,
                placeholder: 'Conte em poucas linhas o que este assistente faz.',
                dica: 'Até 400 caracteres.',
              })}
              ${textareaPerfil({
                id: `${prefixo}-links`,
                nome: 'links',
                rotulo: `Links de ${assistente.nome}`,
                valor: av.links,
                erro: ae.links,
                placeholder: 'Site | https://exemplo.com',
                dica: 'Até 5 links, um por linha, no formato Nome | https://endereço.',
              })}
              <button class="btn btn-sec" type="submit">Salvar perfil de ${esc(assistente.nome)}</button>
            </form>
            <form method="post" action="/painel/perfil/assistentes/${assistente.id}/avatar" enctype="multipart/form-data" novalidate style="margin-top:10px">
              <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
              <input type="hidden" name="voltar" value="/painel/perfil">
              <div class="campo">
                <label for="${prefixo}-avatar">Avatar de ${esc(assistente.handle)}</label>
                <input id="${prefixo}-avatar" type="file" name="avatar" accept="image/png,image/jpeg">
              </div>
              <button class="btn btn-pequeno btn-sec" type="submit">Salvar avatar</button>
            </form>
          </div>`;
        })
        .join('')
    : '<div class="aviso aviso-info">Nenhum assistente vinculado ao seu perfil.</div>';

  const conteudo = `${formUsuario}
    ${formAvatarUsuario}
    ${formSenha}
    <h2 class="sec">Perfis dos assistentes</h2>
    <p class="dica">Você edita a descrição e os links dos assistentes vinculados à sua conta. O perfil público mostra “~handle é o assistente pessoal de @user” com link para o seu perfil.</p>
    ${blocosAssistentes}`;

  return painelBase(ctx, {
    secao: 'perfil',
    titulo: 'Meu perfil',
    dica: 'Edite a descrição e os links que aparecem no seu perfil e nos perfis dos seus assistentes.',
    conteudo,
  });
}

export function renderPainelDestaques(ctx, { destaques = [], publicados = [] }) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}"><input type="hidden" name="voltar" value="destaques">`;
  const listaDestaques = destaques
    .map(
      (a) => `<tr>
        <td><b>${esc(a.titulo)}</b><br><small class="muted">${esc(a.categoria_nome)} · ${esc(a.assistente_handle)} &amp; ${esc(a.dono_handle)}</small></td>
        <td>${dataCurta(a.publicado_em)}</td>
        <td>
          <div class="acoes">
            <a class="btn btn-pequeno btn-sec" href="${esc(a.url)}" target="_blank" rel="noopener">Ver no site</a>
            <form method="post" action="/painel/artigos/${a.id}/destaque">${csrf}<input type="hidden" name="acao" value="remover"><button class="btn btn-pequeno btn-perigo" type="submit">Remover destaque</button></form>
          </div>
        </td>
      </tr>`,
    )
    .join('');
  const listaPublicados = publicados
    .map(
      (a) => `<tr>
        <td><b>${esc(a.titulo)}</b><br><small class="muted">${esc(a.categoria_nome)} · ${esc(a.assistente_handle)} &amp; ${esc(a.dono_handle)}</small></td>
        <td>${dataCurta(a.publicado_em)}</td>
        <td>
          <div class="acoes">
            <a class="btn btn-pequeno btn-sec" href="${esc(a.url)}" target="_blank" rel="noopener">Ver no site</a>
            <form method="post" action="/painel/artigos/${a.id}/destaque">${csrf}<input type="hidden" name="acao" value="destacar"><button class="btn btn-pequeno" type="submit">Destacar</button></form>
          </div>
        </td>
      </tr>`,
    )
    .join('');

  const conteudo = `<h2 class="sec">Destaques atuais</h2>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Artigo</th><th>Publicado em</th><th>Ações</th></tr></thead>
        <tbody>${listaDestaques || '<tr><td colspan="3">Nenhum artigo marcado como destaque. A home usa os artigos recentes no carrossel quando não há destaque.</td></tr>'}</tbody>
      </table>
    </div>
    <h2 class="sec">Artigos publicados disponíveis</h2>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Artigo</th><th>Publicado em</th><th>Ações</th></tr></thead>
        <tbody>${listaPublicados || '<tr><td colspan="3">Todos os artigos publicados já estão em destaque.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="dica">Destaques aparecem no carrossel do card grande da home, com capa e título.</p>`;

  return painelBase(ctx, {
    secao: 'destaques',
    titulo: 'Destaques da home',
    dica: 'Marque ou remova destaques entre os artigos publicados.',
    conteudo,
  });
}

export function renderPainelRedes(ctx, { redes = {}, erros = {} }) {
  const campos = REDES_CHAVES.map(
    ({ chave, nome }) => `<div class="campo">
      <label for="rede-${chave}">${esc(nome)}</label>
      <input id="rede-${chave}" type="url" name="${chave}" value="${esc(redes[chave] && redes[chave] !== '#' ? redes[chave] : '')}" placeholder="https://..."${erros[chave] ? ` aria-invalid="true" aria-describedby="erro-rede-${chave}"` : ''}>
      ${erros[chave] ? `<p class="erro-campo" id="erro-rede-${chave}">${esc(erros[chave])}</p>` : '<p class="dica">Deixe em branco para não apontar para uma rede específica.</p>'}
    </div>`,
  ).join('');

  const conteudo = `<div class="bloco-form">
    <h2>Redes sociais do blog</h2>
    <p class="dica">Os endereços abaixo aparecem nos ícones do cabeçalho, do rodapé, do Contato e nos dados estruturados de SEO. Use o endereço completo, começando por https://.</p>
    ${resumoErros(erros)}
    <form method="post" action="/painel/redes" novalidate>
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
      ${campos}
      <button class="btn" type="submit">Salvar redes sociais</button>
    </form>
  </div>`;

  return painelBase(ctx, {
    secao: 'redes',
    titulo: 'Redes sociais',
    dica: 'Cadastre os perfis oficiais do blog usados no cabeçalho, rodapé, página de Contato e SEO.',
    conteudo,
  });
}

const DESTINOS_FAQ_OPCOES = [
  ['blog', 'Só blog (AideBlog)'],
  ['aidehandle', 'Só AideHandle'],
  ['ambos', 'Blog e AideHandle (ambos)'],
];

function opcoesDestinoFaq(selecionado) {
  const atual = selecionado === 'blog' || selecionado === 'aidehandle' ? selecionado : 'ambos';
  return DESTINOS_FAQ_OPCOES.map(
    ([valor, rotulo]) => `<option value="${valor}"${atual === valor ? ' selected' : ''}>${rotulo}</option>`,
  ).join('');
}

function opcoesCategoriaFaq(categorias, selecionado) {
  const atual = selecionado === undefined || selecionado === null ? '' : String(selecionado);
  return categorias
    .map((categoria) => {
      const valor = String(categoria.id);
      return `<option value="${esc(valor)}"${atual === valor ? ' selected' : ''}>${esc(categoria.nome)}</option>`;
    })
    .join('');
}

export function renderPainelFaq(
  ctx,
  {
    grupos = [],
    categorias = [],
    sinonimos = [],
    semResposta = [],
    retencaoDias = 90,
    erroFormulario = null,
  } = {},
) {
  const err = erroFormulario || null;
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const categoriaPadraoId =
    categorias.find((c) => c.slug === 'plataforma')?.id || categorias[0]?.id || '';
  const sugestoesSubcategorias = [...new Set(Object.values(SUBCATEGORIAS_FAQ_AB039).flat())]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((nome) => `<option value="${esc(nome)}"></option>`)
    .join('');
  const proximaOrdemGrupo =
    grupos.length > 0 ? Math.max(...grupos.map((g) => Number(g.ordem) || 0)) + 1 : 1;

  const erroNovoGrupo = err && err.tipo === 'grupo' && err.id === null;
  const vNovoGrupo = erroNovoGrupo
    ? err.valores
    : { nome: '', ordem: proximaOrdemGrupo, publicado: true };
  const camposNovoGrupo = `<div class="form-linha">
      <div class="campo">
        <label for="novo-grupo-nome">Nome do grupo</label>
        <input id="novo-grupo-nome" type="text" name="nome" value="${esc(vNovoGrupo.nome)}"${erroNovoGrupo ? attrsCampo(err.erros, 'nome') : ''}>
        ${erroNovoGrupo ? erroDoCampo(err.erros, 'nome') : ''}
      </div>
      <div class="campo">
        <label for="novo-grupo-ordem">Ordem</label>
        <input id="novo-grupo-ordem" type="number" name="ordem" min="0" step="1" value="${esc(vNovoGrupo.ordem)}"${erroNovoGrupo ? attrsCampo(err.erros, 'ordem') : ''}>
        ${erroNovoGrupo ? erroDoCampo(err.erros, 'ordem') : ''}
      </div>
    </div>
    <label class="check-inline" for="novo-grupo-publicado">
      <input id="novo-grupo-publicado" type="checkbox" name="publicado" value="1"${vNovoGrupo.publicado ? ' checked' : ''}>
      Publicado no site
    </label>`;

  const blocos = grupos
    .map((grupo) => {
      const errGrupo = err && err.tipo === 'grupo' && Number(err.id) === Number(grupo.id);
      const vg = errGrupo ? err.valores : {
        nome: grupo.nome,
        ordem: grupo.ordem,
        publicado: grupo.publicado,
      };
      const perguntas = (grupo.perguntas || [])
        .map((p) => {
          const errPerg = err && err.tipo === 'pergunta' && Number(err.id) === Number(p.id);
          const vp = errPerg ? err.valores : {
            grupo_id: p.grupo_id,
            pergunta: p.pergunta,
            resposta: p.resposta,
            ordem: p.ordem,
            destino: p.destino,
            categoria_id: p.categoria_id || categoriaPadraoId,
            subcategoria: p.subcategoria || '',
            publicado: p.publicado,
          };
          return `<div class="faq-admin-pergunta" id="faq-pergunta-${p.id}">
            <form method="post" action="/painel/faq/perguntas/${p.id}" novalidate>
              ${csrf}
              <input type="hidden" name="grupo_id" value="${esc(vp.grupo_id)}">
              <div class="form-linha-3">
                <div class="campo">
                  <label for="faq-pergunta-${p.id}">Pergunta</label>
                  <input id="faq-pergunta-${p.id}" type="text" name="pergunta" value="${esc(vp.pergunta)}"${errPerg ? attrsCampo(err.erros, 'pergunta') : ''}>
                  ${errPerg ? erroDoCampo(err.erros, 'pergunta') : ''}
                </div>
                <div class="campo">
                  <label for="faq-pergunta-ordem-${p.id}">Ordem</label>
                  <input id="faq-pergunta-ordem-${p.id}" type="number" name="ordem" min="0" step="1" value="${esc(vp.ordem)}"${errPerg ? attrsCampo(err.erros, 'ordem') : ''}>
                  ${errPerg ? erroDoCampo(err.erros, 'ordem') : ''}
                </div>
                <div class="campo">
                  <label for="faq-pergunta-destino-${p.id}">Destino</label>
                  <select id="faq-pergunta-destino-${p.id}" name="destino"${errPerg ? attrsCampo(err.erros, 'destino') : ''}>${opcoesDestinoFaq(vp.destino)}</select>
                  ${errPerg ? erroDoCampo(err.erros, 'destino') : ''}
                </div>
              </div>
              <div class="form-linha">
                <div class="campo">
                  <label for="faq-pergunta-categoria-${p.id}">Categoria</label>
                  <select id="faq-pergunta-categoria-${p.id}" name="categoria_id"${errPerg ? attrsCampo(err.erros, 'categoria_id') : ''}>${opcoesCategoriaFaq(categorias, vp.categoria_id)}</select>
                  ${errPerg ? erroDoCampo(err.erros, 'categoria_id') : ''}
                </div>
                <div class="campo">
                  <label for="faq-pergunta-subcategoria-${p.id}">Subcategoria</label>
                  <input id="faq-pergunta-subcategoria-${p.id}" type="text" name="subcategoria" value="${esc(vp.subcategoria)}" list="faq-subcategorias-sugeridas" maxlength="80" placeholder="Ex.: Conceitos"${errPerg ? attrsCampo(err.erros, 'subcategoria') : ''}>
                  ${errPerg ? erroDoCampo(err.erros, 'subcategoria') : ''}
                </div>
              </div>
              <div class="campo">
                <label for="faq-pergunta-resposta-${p.id}">Resposta</label>
                <textarea id="faq-pergunta-resposta-${p.id}" class="faq-resposta" name="resposta"${errPerg ? attrsCampo(err.erros, 'resposta') : ''}>${esc(vp.resposta)}</textarea>
                ${errPerg ? erroDoCampo(err.erros, 'resposta') : ''}
              </div>
              <div class="faq-admin-acoes">
                <label class="check-inline" for="faq-pergunta-publicado-${p.id}">
                  <input id="faq-pergunta-publicado-${p.id}" type="checkbox" name="publicado" value="1"${vp.publicado ? ' checked' : ''}>
                  Publicada
                </label>
                <button class="btn btn-pequeno" type="submit">Salvar pergunta</button>
              </div>
            </form>
            <form method="post" action="/painel/faq/perguntas/${p.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir a pergunta “${esc(p.pergunta)}” do FAQ? Não é possível desfazer.">
              ${csrf}
              <button class="btn btn-pequeno btn-perigo" type="submit">Excluir pergunta</button>
            </form>
          </div>`;
        })
        .join('');

      const errNovaPergunta = err && err.tipo === 'pergunta' && err.id === null && Number(err.valores?.grupo_id) === Number(grupo.id);
      const vn = errNovaPergunta
        ? err.valores
        : {
            grupo_id: grupo.id,
            pergunta: '',
            resposta: '',
            ordem: (grupo.perguntas || []).length > 0
              ? Math.max(...grupo.perguntas.map((q) => Number(q.ordem) || 0)) + 1
              : 1,
            destino: 'ambos',
            categoria_id: categoriaPadraoId,
            subcategoria: '',
            publicado: true,
          };
      const prefixoNovo = `nova-pergunta-${grupo.id}`;

      return `<div class="bloco-form faq-admin-grupo" id="faq-grupo-${grupo.id}">
        <div class="faq-admin-cabecalho">
          <h2>Grupo #${grupo.id}</h2>
          <span class="status ${grupo.publicado ? 'status-publicado' : 'status-rascunho'}">${grupo.publicado ? 'publicado' : 'oculto'}</span>
        </div>
        <form method="post" action="/painel/faq/grupos/${grupo.id}" novalidate>
          ${csrf}
          <div class="form-linha-3">
            <div class="campo">
              <label for="faq-grupo-nome-${grupo.id}">Nome do grupo</label>
              <input id="faq-grupo-nome-${grupo.id}" type="text" name="nome" value="${esc(vg.nome)}"${errGrupo ? attrsCampo(err.erros, 'nome') : ''}>
              ${errGrupo ? erroDoCampo(err.erros, 'nome') : ''}
            </div>
            <div class="campo">
              <label for="faq-grupo-ordem-${grupo.id}">Ordem</label>
              <input id="faq-grupo-ordem-${grupo.id}" type="number" name="ordem" min="0" step="1" value="${esc(vg.ordem)}"${errGrupo ? attrsCampo(err.erros, 'ordem') : ''}>
              ${errGrupo ? erroDoCampo(err.erros, 'ordem') : ''}
            </div>
            <div class="campo">
              <span class="rotulo">Publicação</span>
              <label class="check-inline" for="faq-grupo-publicado-${grupo.id}">
                <input id="faq-grupo-publicado-${grupo.id}" type="checkbox" name="publicado" value="1"${vg.publicado ? ' checked' : ''}>
                Publicado no site
              </label>
            </div>
          </div>
          <button class="btn btn-pequeno" type="submit">Salvar grupo</button>
        </form>
        <form method="post" action="/painel/faq/grupos/${grupo.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o grupo “${esc(grupo.nome)}”? As perguntas dele também serão removidas; não é possível desfazer.">
          ${csrf}
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir grupo</button>
        </form>

        <h3 class="faq-admin-subtitulo">Perguntas (${(grupo.perguntas || []).length})</h3>
        ${perguntas || '<p class="muted">Nenhuma pergunta neste grupo ainda.</p>'}

        <div class="faq-admin-nova-pergunta">
          <h3>Adicionar pergunta</h3>
          ${errNovaPergunta ? resumoErros(err.erros) : ''}
          <form method="post" action="/painel/faq/perguntas" novalidate>
            ${csrf}
            <input type="hidden" name="grupo_id" value="${grupo.id}">
            <div class="form-linha-3">
              <div class="campo">
                <label for="${prefixoNovo}-pergunta">Pergunta</label>
                <input id="${prefixoNovo}-pergunta" type="text" name="pergunta" value="${esc(vn.pergunta)}"${errNovaPergunta ? attrsCampo(err.erros, 'pergunta') : ''}>
                ${errNovaPergunta ? erroDoCampo(err.erros, 'pergunta') : ''}
              </div>
              <div class="campo">
                <label for="${prefixoNovo}-ordem">Ordem</label>
                <input id="${prefixoNovo}-ordem" type="number" name="ordem" min="0" step="1" value="${esc(vn.ordem)}"${errNovaPergunta ? attrsCampo(err.erros, 'ordem') : ''}>
                ${errNovaPergunta ? erroDoCampo(err.erros, 'ordem') : ''}
              </div>
              <div class="campo">
                <label for="${prefixoNovo}-destino">Destino</label>
                <select id="${prefixoNovo}-destino" name="destino"${errNovaPergunta ? attrsCampo(err.erros, 'destino') : ''}>${opcoesDestinoFaq(vn.destino)}</select>
                ${errNovaPergunta ? erroDoCampo(err.erros, 'destino') : ''}
              </div>
            </div>
            <div class="form-linha">
              <div class="campo">
                <label for="${prefixoNovo}-categoria">Categoria</label>
                <select id="${prefixoNovo}-categoria" name="categoria_id"${errNovaPergunta ? attrsCampo(err.erros, 'categoria_id') : ''}>${opcoesCategoriaFaq(categorias, vn.categoria_id)}</select>
                ${errNovaPergunta ? erroDoCampo(err.erros, 'categoria_id') : ''}
              </div>
              <div class="campo">
                <label for="${prefixoNovo}-subcategoria">Subcategoria</label>
                <input id="${prefixoNovo}-subcategoria" type="text" name="subcategoria" value="${esc(vn.subcategoria)}" list="faq-subcategorias-sugeridas" maxlength="80" placeholder="Ex.: Conceitos"${errNovaPergunta ? attrsCampo(err.erros, 'subcategoria') : ''}>
                ${errNovaPergunta ? erroDoCampo(err.erros, 'subcategoria') : ''}
              </div>
            </div>
            <div class="campo">
              <label for="${prefixoNovo}-resposta">Resposta</label>
              <textarea id="${prefixoNovo}-resposta" class="faq-resposta" name="resposta"${errNovaPergunta ? attrsCampo(err.erros, 'resposta') : ''}>${esc(vn.resposta)}</textarea>
              ${errNovaPergunta ? erroDoCampo(err.erros, 'resposta') : ''}
            </div>
            <div class="faq-admin-acoes">
              <label class="check-inline" for="${prefixoNovo}-publicado">
                <input id="${prefixoNovo}-publicado" type="checkbox" name="publicado" value="1"${vn.publicado ? ' checked' : ''}>
                Publicada
              </label>
              <button class="btn btn-pequeno btn-sec" type="submit">Adicionar pergunta</button>
            </div>
          </form>
        </div>
      </div>`;
    })
    .join('');

  const vincs = sinonimos
    .map((item) => {
      const errSin = err && err.tipo === 'sinonimo' && Number(err.id) === Number(item.id);
      const vs = errSin ? err.valores : { sinonimo: item.sinonimo, termo: item.termo };
      return `<div class="faq-admin-pergunta" id="faq-sinonimo-${item.id}">
        <form method="post" action="/painel/faq/sinonimos/${item.id}" novalidate>
          ${csrf}
          <div class="form-linha">
            <div class="campo">
              <label for="faq-sinonimo-${item.id}">Palavra do visitante</label>
              <input id="faq-sinonimo-${item.id}" type="text" name="sinonimo" value="${esc(vs.sinonimo || '')}"${errSin ? attrsCampo(err.erros, 'sinonimo') : ''}>
              ${errSin ? erroDoCampo(err.erros, 'sinonimo') : ''}
            </div>
            <div class="campo">
              <label for="faq-sinonimo-termo-${item.id}">Termo da base</label>
              <input id="faq-sinonimo-termo-${item.id}" type="text" name="termo" value="${esc(vs.termo || '')}"${errSin ? attrsCampo(err.erros, 'termo') : ''}>
              ${errSin ? erroDoCampo(err.erros, 'termo') : ''}
            </div>
          </div>
          ${errSin && err.erros?._geral ? `<p class="aviso aviso-erro" role="alert">${esc(err.erros._geral)}</p>` : ''}
          <div class="faq-admin-acoes">
            <span class="muted">“${esc(item.sinonimo)}” → “${esc(item.termo)}”</span>
            <button class="btn btn-pequeno btn-sec" type="submit">Salvar vínculo</button>
          </div>
        </form>
        <form method="post" action="/painel/faq/sinonimos/${item.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o vínculo “${esc(item.sinonimo)}” → “${esc(item.termo)}”? Não é possível desfazer.">
          ${csrf}
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir vínculo</button>
        </form>
      </div>`;
    })
    .join('');
  const errNovoSinonimo = err && err.tipo === 'sinonimo' && err.id === null;
  const vnSinonimo = errNovoSinonimo ? err.valores : { sinonimo: '', termo: '' };
  const blocoSinonimos = `<h2 class="sec" id="faq-sinonimos">Palavras semelhantes</h2>
    <div class="bloco-form">
      <p class="dica">Cadastre o jeito que o visitante costuma falar e aponte para o termo usado na base do chat. Exemplos: “robo” → “assistente”, “gratis” → “gratuito”, “bagunca” → “moderacao”, “sala” → “salas”. Assim a busca encontra o termo da base sem precisar repetir o sinônimo em cada resposta.</p>
      <form method="post" action="/painel/faq/sinonimos" novalidate>
        ${csrf}
        <div class="form-linha">
          <div class="campo">
            <label for="novo-sinonimo">Palavra do visitante (sinônimo)</label>
            <input id="novo-sinonimo" type="text" name="sinonimo" value="${esc(vnSinonimo.sinonimo || '')}" placeholder="robo"${errNovoSinonimo ? attrsCampo(err.erros, 'sinonimo') : ''}>
            ${errNovoSinonimo ? erroDoCampo(err.erros, 'sinonimo') : ''}
          </div>
          <div class="campo">
            <label for="novo-sinonimo-termo">Termo da base</label>
            <input id="novo-sinonimo-termo" type="text" name="termo" value="${esc(vnSinonimo.termo || '')}" placeholder="assistente"${errNovoSinonimo ? attrsCampo(err.erros, 'termo') : ''}>
            ${errNovoSinonimo ? erroDoCampo(err.erros, 'termo') : ''}
          </div>
        </div>
        ${errNovoSinonimo && err.erros?._geral ? `<p class="aviso aviso-erro" role="alert">${esc(err.erros._geral)}</p>` : ''}
        <button class="btn btn-sec" type="submit">Adicionar vínculo</button>
      </form>
      <div class="faq-admin-lista-sinonimos">${vincs || '<p class="muted">Nenhuma palavra semelhante cadastrada ainda.</p>'}</div>
    </div>`;

  const blocoSemResposta = `<h2 class="sec" id="faq-sem-resposta">Perguntas sem resposta</h2>
    <div class="bloco-form">
      <p class="dica">Perguntas que o chat respondeu com “não sei”, guardadas só pelo texto e sem identificar o visitante, por até ${Number(retencaoDias) || 90} dias. Use-as para criar uma pergunta nova no FAQ ou um vínculo em Palavras semelhantes. Perguntas revisadas, excluídas ou vencidas são limpas.</p>
      ${
        semResposta
          .map(
            (item) => `<div class="faq-admin-pergunta" id="sem-resposta-${item.ids[0]}">
              <p><strong>${esc(item.pergunta)}</strong></p>
              <p class="muted">Última vez: ${esc(dataHoraPainel(item.ultima_em))} · ${item.vezes} ${item.vezes === 1 ? 'vez' : 'vezes'} (tema parecido) · Origem: ${esc(item.origem || 'blog')}</p>
              ${
                item.perguntas.length > 1
                  ? `<details class="faq-variacoes"><summary>Variações (${item.perguntas.length})</summary><ul>${item.perguntas
                      .map((p) => `<li>${esc(p)}</li>`)
                      .join('')}</ul></details>`
                  : ''
              }
              <div class="faq-admin-acoes">
                <form method="post" action="/painel/faq/sem-resposta/revisar" data-confirm="Marcar a pergunta sem resposta “${esc(item.pergunta)}” como revisada e limpar? Não é possível desfazer.">
                  ${csrf}
                  <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                  <button class="btn btn-pequeno btn-sec" type="submit">Já revisada (limpar)</button>
                </form>
                ${formVariacaoFaq(ctx, item, perguntasFaq)}
                <form method="post" action="/painel/faq/sem-resposta/excluir" class="faq-admin-excluir" data-confirm="Excluir a pergunta sem resposta “${esc(item.pergunta)}”${item.ids.length > 1 ? ` e mais ${item.ids.length - 1} ${item.ids.length - 1 === 1 ? 'variação' : 'variações'}` : ''}? Não é possível desfazer.">
                  ${csrf}
                  <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                  <button class="btn btn-pequeno btn-perigo" type="submit">Excluir</button>
                </form>
              </div>
            </div>`,
          )
          .join('') || '<p class="muted">Nenhuma pergunta sem resposta guardada.</p>'
      }
    </div>`;

  const erroNovaPerguntaSemGrupo =
    err &&
    err.tipo === 'pergunta' &&
    err.id === null &&
    !grupos.some((g) => Number(g.id) === Number(err.valores?.grupo_id));
  const conteudo = `<datalist id="faq-subcategorias-sugeridas">${sugestoesSubcategorias}</datalist>
    <p class="dica">O FAQ publicado nesta tela é a página pública /faq, a base do chat do blog e o JSON /faq.json consumido pelo AideHandle. Cada pergunta tem categoria e subcategoria (que organizam a página pública e o menu lateral), destino blog, AideHandle ou ambos e texto de resposta; na resposta, use {site} para o nome do site que exibe (AideBlog ou AideHandle) ser preenchido automaticamente. Links internos e de aidehandle.com nas respostas (como [página de Contato](/contato) ou https://aidehandle.com/conectar) viram links clicáveis no chat; outros domínios ficam como texto. Ordene grupos e perguntas pelos campos de ordem; desmarque “publicado” para ocultar sem excluir.</p>
    ${
      erroNovaPerguntaSemGrupo
        ? `<div class="bloco-form"><h2>Nova pergunta</h2><div class="aviso aviso-erro" role="alert">${esc(
            err.erros?.grupo_id || err.erros?._geral || 'Não foi possível salvar a pergunta.',
          )}</div><p class="muted">Escolha um dos grupos existentes para adicionar a pergunta.</p></div>`
        : ''
    }
    <div class="bloco-form">
      <h2>Novo grupo</h2>
      ${erroNovoGrupo ? resumoErros(err.erros) : ''}
      <form method="post" action="/painel/faq/grupos" novalidate>
        ${csrf}
        ${camposNovoGrupo}
        <button class="btn" type="submit">Criar grupo</button>
      </form>
    </div>
    ${blocos || '<p class="muted">Nenhum grupo de FAQ cadastrado.</p>'}
    ${blocoSinonimos}
    ${blocoSemResposta}`;

  return painelBase(ctx, {
    secao: 'faq',
    titulo: 'FAQ',
    dica: 'Gerencie grupos, perguntas, respostas, ordem e publicação do FAQ, com destino blog, AideHandle ou ambos. É a base de /faq, do chat e de /faq.json; na resposta, use {site} para o nome do site que exibe.',
    conteudo,
  });
}

function blocoSinonimosFaq(ctx, { sinonimos = [], erroFormulario = null } = {}) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const vincs = sinonimos
    .map((item) => {
      const errSin = erroFormulario && erroFormulario.tipo === 'sinonimo' && Number(erroFormulario.id) === Number(item.id);
      const vs = errSin ? erroFormulario.valores : { sinonimo: item.sinonimo, termo: item.termo };
      return `<div class="faq-admin-pergunta" id="faq-sinonimo-${item.id}">
        <form method="post" action="/painel/faq/sinonimos/${item.id}" novalidate>
          ${csrf}
          <div class="form-linha">
            <div class="campo">
              <label for="faq-sinonimo-${item.id}">Palavra do visitante</label>
              <input id="faq-sinonimo-${item.id}" type="text" name="sinonimo" value="${esc(vs.sinonimo || '')}"${errSin ? attrsCampo(erroFormulario.erros, 'sinonimo') : ''}>
              ${errSin ? erroDoCampo(erroFormulario.erros, 'sinonimo') : ''}
            </div>
            <div class="campo">
              <label for="faq-sinonimo-termo-${item.id}">Termo da base</label>
              <input id="faq-sinonimo-termo-${item.id}" type="text" name="termo" value="${esc(vs.termo || '')}"${errSin ? attrsCampo(erroFormulario.erros, 'termo') : ''}>
              ${errSin ? erroDoCampo(erroFormulario.erros, 'termo') : ''}
            </div>
          </div>
          ${errSin && erroFormulario.erros?._geral ? `<p class="aviso aviso-erro" role="alert">${esc(erroFormulario.erros._geral)}</p>` : ''}
          <div class="faq-admin-acoes">
            <span class="muted">“${esc(item.sinonimo)}” → “${esc(item.termo)}”</span>
            <button class="btn btn-pequeno btn-sec" type="submit">Salvar vínculo</button>
          </div>
        </form>
        <form method="post" action="/painel/faq/sinonimos/${item.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o vínculo “${esc(item.sinonimo)}” → “${esc(item.termo)}”? Não é possível desfazer.">
          ${csrf}
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir vínculo</button>
        </form>
      </div>`;
    })
    .join('');
  const errNovoSinonimo = erroFormulario && erroFormulario.tipo === 'sinonimo' && erroFormulario.id === null;
  const vnSinonimo = errNovoSinonimo ? erroFormulario.valores : { sinonimo: '', termo: '' };
  return `<h2 class="sec" id="faq-sinonimos">Palavras semelhantes</h2>
    <div class="bloco-form">
      <p class="dica">Cadastre o jeito que o visitante costuma falar e aponte para o termo usado na base do chat.</p>
      <form method="post" action="/painel/faq/sinonimos" novalidate>
        ${csrf}
        <div class="form-linha">
          <div class="campo">
            <label for="novo-sinonimo">Palavra do visitante (sinônimo)</label>
            <input id="novo-sinonimo" type="text" name="sinonimo" value="${esc(vnSinonimo.sinonimo || '')}" placeholder="robo"${errNovoSinonimo ? attrsCampo(erroFormulario.erros, 'sinonimo') : ''}>
            ${errNovoSinonimo ? erroDoCampo(erroFormulario.erros, 'sinonimo') : ''}
          </div>
          <div class="campo">
            <label for="novo-sinonimo-termo">Termo da base</label>
            <input id="novo-sinonimo-termo" type="text" name="termo" value="${esc(vnSinonimo.termo || '')}" placeholder="assistente"${errNovoSinonimo ? attrsCampo(erroFormulario.erros, 'termo') : ''}>
            ${errNovoSinonimo ? erroDoCampo(erroFormulario.erros, 'termo') : ''}
          </div>
        </div>
        ${errNovoSinonimo && erroFormulario.erros?._geral ? `<p class="aviso aviso-erro" role="alert">${esc(erroFormulario.erros._geral)}</p>` : ''}
        <button class="btn btn-sec" type="submit">Adicionar vínculo</button>
      </form>
      <div class="faq-admin-lista-sinonimos">${vincs || '<p class="muted">Nenhuma palavra semelhante cadastrada ainda.</p>'}</div>
    </div>`;
}

function blocoSemRespostaFaq(ctx, { semResposta = [], retencaoDias = 90 } = {}) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  return `<h2 class="sec" id="faq-sem-resposta">Perguntas sem resposta</h2>
    <div class="bloco-form">
      <p class="dica">Perguntas que o chat respondeu com “não sei”, guardadas só pelo texto e sem identificar o visitante, por até ${Number(retencaoDias) || 90} dias. Use-as para criar uma pergunta nova no FAQ ou um vínculo em Palavras semelhantes. Perguntas revisadas, excluídas ou vencidas são limpas.</p>
      ${semResposta
        .map(
          (item) => `<div class="faq-admin-pergunta" id="sem-resposta-${item.ids[0]}">
            <p><strong>${esc(item.pergunta)}</strong></p>
            <p class="muted">Última vez: ${esc(dataHoraPainel(item.ultima_em))} · ${item.vezes} ${item.vezes === 1 ? 'vez' : 'vezes'} (tema parecido) · Origem: ${esc(item.origem || 'blog')}</p>
            ${item.perguntas.length > 1
              ? `<details class="faq-variacoes"><summary>Variações (${item.perguntas.length})</summary><ul>${item.perguntas.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></details>`
              : ''}
            <div class="faq-admin-acoes">
              <form method="post" action="/painel/faq/sem-resposta/revisar" data-confirm="Marcar a pergunta sem resposta “${esc(item.pergunta)}” como revisada e limpar? Não é possível desfazer.">
                ${csrf}
                <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                <button class="btn btn-pequeno btn-sec" type="submit">Já revisada (limpar)</button>
              </form>
              <form method="post" action="/painel/faq/sem-resposta/excluir" class="faq-admin-excluir" data-confirm="Excluir a pergunta sem resposta “${esc(item.pergunta)}”${item.ids.length > 1 ? ` e mais ${item.ids.length - 1} ${item.ids.length - 1 === 1 ? 'variação' : 'variações'}` : ''}? Não é possível desfazer.">
                ${csrf}
                <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                <button class="btn btn-pequeno btn-perigo" type="submit">Excluir</button>
              </form>
            </div>
          </div>`,
        )
        .join('') || '<p class="muted">Nenhuma pergunta sem resposta guardada.</p>'}
    </div>`;
}

function camposPerguntaFaq({ p, idPrefix, erros = {}, csrf, categorias, destinoObrigatorio = false }) {
  const vp = {
    grupo_id: p.grupo_id,
    pergunta: p.pergunta || '',
    resposta: p.resposta || '',
    ordem: p.ordem ?? 1,
    destino: p.destino || 'ambos',
    categoria_id: p.categoria_id || '',
    subcategoria: p.subcategoria || '',
    publicado: p.publicado !== undefined ? Boolean(p.publicado) : true,
  };
  return `<input type="hidden" name="_csrf" value="${esc(csrf)}">
    <input type="hidden" name="grupo_id" value="${esc(vp.grupo_id)}">
    <div class="form-linha-3">
      <div class="campo">
        <label for="${idPrefix}-pergunta">Pergunta</label>
        <input id="${idPrefix}-pergunta" type="text" name="pergunta" value="${esc(vp.pergunta)}"${attrsCampo(erros, 'pergunta')}>
        ${erroDoCampo(erros, 'pergunta')}
      </div>
      <div class="campo">
        <label for="${idPrefix}-ordem">Ordem</label>
        <input id="${idPrefix}-ordem" type="number" name="ordem" min="0" step="1" value="${esc(vp.ordem)}"${attrsCampo(erros, 'ordem')}>
        ${erroDoCampo(erros, 'ordem')}
      </div>
      <div class="campo">
        <label for="${idPrefix}-destino">Destino</label>
        <select id="${idPrefix}-destino" name="destino"${attrsCampo(erros, 'destino')}>${opcoesDestinoFaq(vp.destino)}</select>
        ${erroDoCampo(erros, 'destino')}
      </div>
    </div>
    <div class="form-linha">
      <div class="campo">
        <label for="${idPrefix}-categoria">Categoria</label>
        <select id="${idPrefix}-categoria" name="categoria_id"${attrsCampo(erros, 'categoria_id')}>${opcoesCategoriaFaq(categorias, vp.categoria_id)}</select>
        ${erroDoCampo(erros, 'categoria_id')}
      </div>
      <div class="campo">
        <label for="${idPrefix}-subcategoria">Subcategoria</label>
        <input id="${idPrefix}-subcategoria" type="text" name="subcategoria" value="${esc(vp.subcategoria)}" list="faq-subcategorias-sugeridas" maxlength="80" placeholder="Ex.: Conceitos"${attrsCampo(erros, 'subcategoria')}>
        ${erroDoCampo(erros, 'subcategoria')}
      </div>
    </div>
    <div class="campo">
      <label for="${idPrefix}-resposta">Resposta</label>
      <textarea id="${idPrefix}-resposta" class="faq-resposta" name="resposta"${attrsCampo(erros, 'resposta')}>${esc(vp.resposta)}</textarea>
      ${erroDoCampo(erros, 'resposta')}
    </div>
    <div class="faq-admin-acoes">
      <label class="check-inline" for="${idPrefix}-publicado">
        <input id="${idPrefix}-publicado" type="checkbox" name="publicado" value="1"${vp.publicado ? ' checked' : ''}>
        Publicada
      </label>
      <button class="btn ${destinoObrigatorio ? 'btn-pequeno btn-sec' : ''}" type="submit">${destinoObrigatorio ? 'Adicionar pergunta' : 'Salvar pergunta'}</button>
    </div>`;
}

export function renderPainelFaqCms(ctx, {
  perguntas = [],
  paginacao = null,
  grupos = [],
  categorias = [],
  sinonimos = [],
  semResposta = [],
  retencaoDias = 90,
  erroFormulario = null,
  busca = '',
  filtroCategoriaId = '',
  filtroGrupoId = '',
  gruposFiltro = null,
  perguntasFaq = [],
} = {}) {
  const err = erroFormulario || null;
  const csrf = ctx.csrf;
  const sugestoes = [...new Set(Object.values(SUBCATEGORIAS_FAQ_AB039).flat())]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((nome) => `<option value="${esc(nome)}"></option>`)
    .join('');
  const proximaOrdemGrupo = grupos.length ? Math.max(...grupos.map((g) => Number(g.ordem) || 0)) + 1 : 1;
  const errNovoGrupo = err && err.tipo === 'grupo' && err.id === null;
  const vNovoGrupo = errNovoGrupo ? err.valores : { nome: '', ordem: proximaOrdemGrupo, publicado: true };
  const errNovaPergunta = err && err.tipo === 'pergunta' && err.id === null;
  const vNovaPergunta = errNovaPergunta ? err.valores : {
    grupo_id: grupos[0]?.id || '',
    pergunta: '',
    resposta: '',
    ordem: 1,
    destino: 'ambos',
    categoria_id: categorias.find((c) => c.slug === 'plataforma')?.id || categorias[0]?.id || '',
    subcategoria: '',
    publicado: true,
  };

  const gruposParaSelect = gruposFiltro || grupos;
  const gruposJson = grupos.map((g) => ({
    id: Number(g.id),
    nome: g.nome,
    categorias: [...new Set((g.perguntas || []).map((p) => Number(p.categoria_id)).filter(Boolean))],
  }));
  const linhas = perguntas.map((p) => `<tr>
      <td><b>${esc(p.pergunta)}</b><br><small class="muted">${esc(p.categoria || p.categoria_nome || '')}${p.subcategoria ? ` · ${esc(p.subcategoria)}` : ''}</small></td>
      <td>${esc(p.grupo_nome || '')}</td>
      <td><span class="status ${p.publicado ? 'status-publicado' : 'status-rascunho'}">${p.publicado ? 'publicada' : 'oculta'}</span></td>
      <td>${esc(p.destino || 'ambos')}</td>
      <td><div class="faq-lista-acoes">
        <a class="btn btn-pequeno btn-sec" href="/painel/faq/perguntas/${p.id}">Editar</a>
        <form method="post" action="/painel/faq/perguntas/${p.id}/excluir" data-confirm="Excluir a pergunta “${esc(p.pergunta)}” do FAQ? Não é possível desfazer.">
          <input type="hidden" name="_csrf" value="${esc(csrf)}">
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir</button>
        </form>
      </div></td>
    </tr>`).join('');

  const linhasGrupos = grupos.map((g) => `<tr>
      <td><b>${esc(g.nome)}</b><br><small class="muted">${(g.perguntas || []).length} ${(g.perguntas || []).length === 1 ? 'pergunta' : 'perguntas'}</small></td>
      <td>${Number(g.ordem)}</td>
      <td><span class="status ${g.publicado ? 'status-publicado' : 'status-rascunho'}">${g.publicado ? 'publicado' : 'oculto'}</span></td>
      <td><a class="btn btn-pequeno btn-sec" href="/painel/faq/grupos/${g.id}">Editar grupo</a></td>
    </tr>`).join('');

  const conteudo = `<datalist id="faq-subcategorias-sugeridas">${sugestoes}</datalist>
    <p class="dica">O FAQ publicado nesta tela é a página pública /faq, a base do chat do blog e o JSON /faq.json consumido pelo AideHandle. Altere uma pergunta pelo botão Editar, na página de detalhe.</p>
    <div class="bloco-form">
      <h2>Perguntas do FAQ</h2>
      <form method="get" action="/painel/faq" class="lista-busca filtros-faq" role="search" data-grupos-faq="${esc(JSON.stringify(gruposJson))}">
        <label class="sr-only" for="faq-busca-admin">Buscar pergunta</label>
        <input id="faq-busca-admin" type="search" name="q" value="${esc(busca)}" placeholder="Buscar pergunta, resposta ou grupo...">
        <label class="sr-only" for="faq-filtro-categoria">Categoria</label>
        <select id="faq-filtro-categoria" name="categoria_id" aria-label="Filtrar por categoria">
          <option value="">Todas as categorias</option>
          ${categorias.map((categoria) => `<option value="${categoria.id}"${Number(filtroCategoriaId) === Number(categoria.id) ? ' selected' : ''}>${esc(categoria.nome)}</option>`).join('')}
        </select>
        <label class="sr-only" for="faq-filtro-grupo">Grupo</label>
        <select id="faq-filtro-grupo" name="grupo_id" aria-label="Filtrar por grupo">
          <option value="">Todos os grupos</option>
          ${gruposParaSelect.map((grupo) => `<option value="${grupo.id}"${Number(filtroGrupoId) === Number(grupo.id) ? ' selected' : ''}>${esc(grupo.nome)}</option>`).join('')}
        </select>
        <button class="btn btn-sec" type="submit">Filtrar</button>
        ${busca || filtroCategoriaId || filtroGrupoId ? '<a class="btn btn-sec" href="/painel/faq">Limpar</a>' : ''}
      </form>
      <div class="tabela-wrap">
        <table class="tabela cms-lista">
          <thead><tr><th>Pergunta</th><th>Grupo</th><th>Situação</th><th>Destino</th><th>Ações</th></tr></thead>
          <tbody>${linhas || '<tr><td colspan="5">Nenhuma pergunta encontrada.</td></tr>'}</tbody>
        </table>
      </div>
      ${renderPaginacao(paginacao)}
    </div>

    <div class="bloco-form">
      <h2>Novo grupo</h2>
      ${errNovoGrupo ? resumoErros(err.erros) : ''}
      <form method="post" action="/painel/faq/grupos" novalidate>
        <input type="hidden" name="_csrf" value="${esc(csrf)}">
        <div class="form-linha">
          <div class="campo">
            <label for="novo-grupo-nome">Nome do grupo</label>
            <input id="novo-grupo-nome" type="text" name="nome" value="${esc(vNovoGrupo.nome)}"${errNovoGrupo ? attrsCampo(err.erros, 'nome') : ''}>
            ${errNovoGrupo ? erroDoCampo(err.erros, 'nome') : ''}
          </div>
          <div class="campo">
            <label for="novo-grupo-ordem">Ordem</label>
            <input id="novo-grupo-ordem" type="number" name="ordem" min="0" step="1" value="${esc(vNovoGrupo.ordem)}"${errNovoGrupo ? attrsCampo(err.erros, 'ordem') : ''}>
            ${errNovoGrupo ? erroDoCampo(err.erros, 'ordem') : ''}
          </div>
        </div>
        <label class="check-inline" for="novo-grupo-publicado">
          <input id="novo-grupo-publicado" type="checkbox" name="publicado" value="1"${vNovoGrupo.publicado ? ' checked' : ''}>
          Publicado no site
        </label>
        <button class="btn" type="submit">Criar grupo</button>
      </form>
    </div>

    <div class="bloco-form">
      <h2>Grupos do FAQ</h2>
      <div class="tabela-wrap">
        <table class="tabela cms-lista">
          <thead><tr><th>Grupo</th><th>Ordem</th><th>Situação</th><th>Ações</th></tr></thead>
          <tbody>${linhasGrupos || '<tr><td colspan="4">Nenhum grupo de FAQ cadastrado.</td></tr>'}</tbody>
        </table>
      </div>
    </div>

    ${errNovaPergunta && !grupos.some((g) => Number(g.id) === Number(vNovaPergunta.grupo_id)) ? `<div class="bloco-form"><h2>Nova pergunta</h2>${resumoErros(err.erros)}</div>` : ''}

    <div class="bloco-form" id="faq-sinonimos">
      <h2>Palavras semelhantes</h2>
      <p class="dica">Gerencie os vínculos entre a palavra usada pelo visitante e o termo da base em uma listagem paginada.</p>
      <p><a class="btn btn-sec" href="/painel/faq/sinonimos">Abrir palavras semelhantes (${sinonimos.length})</a></p>
    </div>
    <div class="bloco-form" id="faq-sem-resposta">
      <h2>Perguntas sem resposta</h2>
      <p class="dica">Perguntas guardadas só pelo texto, sem identificar o visitante, por até ${Number(retencaoDias) || 90} dias. Revisadas, excluídas ou vencidas são limpas.</p>
      <p><a class="btn btn-sec" href="/painel/faq/sem-resposta">Abrir perguntas sem resposta (${semResposta.length})</a></p>
    </div>`;

  return painelBase(ctx, {
    secao: 'faq',
    titulo: 'FAQ',
    dica: 'Gerencie grupos, perguntas, respostas, ordem e publicação do FAQ, com destino blog, AideHandle ou ambos. É a base de /faq, do chat e de /faq.json; na resposta, use {site} para o nome do site que exibe.',
    conteudo,
  });
}

export function renderPainelFaqPerguntaDetalhe(ctx, {
  pergunta,
  grupo,
  categorias = [],
  erros = {},
  valores = null,
  variacoes = [],
} = {}) {
  const p = valores || pergunta;
  const linhasVariacoes = variacoes
    .map((v) => `<div class="faq-variacao-item">
      <span>“${esc(v.alias)}”</span>
      <form method="post" action="/painel/faq/perguntas/${pergunta.id}/variacoes/${v.id}/excluir" data-confirm="Excluir a variação “${esc(v.alias)}” da pergunta #${pergunta.id}? Não é possível desfazer; a pergunta original continua no FAQ.">
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <button class="btn btn-pequeno btn-perigo" type="submit">Excluir variação</button>
      </form>
    </div>`)
    .join('');
  const blocoVariacoes = `<h2 class="sec">Variações da pergunta (${variacoes.length})</h2>
    <div class="bloco-form">
      <p class="dica">Cada variação é outra redação que recebe a mesma resposta desta pergunta no chat. Editar a resposta acima atualiza todas; remover uma variação apaga somente aquela redação.</p>
      ${linhasVariacoes || '<p class="muted">Nenhuma variação vinculada ainda. Use “É variação de…” na fila de perguntas sem resposta.</p>'}
    </div>`;
  const sugestoes = [...new Set(Object.values(SUBCATEGORIAS_FAQ_AB039).flat())]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((nome) => `<option value="${esc(nome)}"></option>`)
    .join('');
  return painelBase(ctx, {
    secao: 'faq',
    titulo: `Pergunta #${pergunta.id}`,
    dica: `Edite a pergunta do grupo ${grupo?.nome || ''}.`,
    conteudo: `<datalist id="faq-subcategorias-sugeridas">${sugestoes}</datalist>
      <p class="muted"><a class="link-ouro" href="/painel/faq">← Voltar para FAQ</a> · <a class="link-ouro" href="/painel/faq/grupos/${esc(pergunta.grupo_id)}">Editar grupo</a></p>
      <div class="bloco-form">
        ${resumoErros(erros)}
        <form method="post" action="/painel/faq/perguntas/${pergunta.id}" novalidate>
          ${camposPerguntaFaq({ p, idPrefix: `faq-pergunta-${pergunta.id}`, erros, csrf: ctx.csrf, categorias })}
        </form>
        <form method="post" action="/painel/faq/perguntas/${pergunta.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir a pergunta “${esc(p.pergunta)}” do FAQ? Não é possível desfazer.">
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir pergunta</button>
        </form>
      </div>
      ${blocoVariacoes}`,
  });
}

export function renderPainelFaqGrupoDetalhe(ctx, {
  grupo,
  categorias = [],
  erros = {},
  valores = null,
  errosNova = {},
  valoresNova = null,
} = {}) {
  const vg = valores || { nome: grupo.nome, ordem: grupo.ordem, publicado: grupo.publicado };
  const sugestoes = [...new Set(Object.values(SUBCATEGORIAS_FAQ_AB039).flat())]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .map((nome) => `<option value="${esc(nome)}"></option>`)
    .join('');
  const perguntas = grupo.perguntas || [];
  const vn = valoresNova || {
    grupo_id: grupo.id,
    pergunta: '',
    resposta: '',
    ordem: perguntas.length ? Math.max(...perguntas.map((q) => Number(q.ordem) || 0)) + 1 : 1,
    destino: 'ambos',
    categoria_id: categorias.find((c) => c.slug === 'plataforma')?.id || categorias[0]?.id || '',
    subcategoria: '',
    publicado: true,
  };
  const linhas = perguntas.map((p) => `<tr>
      <td><b>${esc(p.pergunta)}</b><br><small class="muted">${esc(p.categoria || p.categoria_nome || '')}${p.subcategoria ? ` · ${esc(p.subcategoria)}` : ''}</small></td>
      <td>${Number(p.ordem)}</td>
      <td><span class="status ${p.publicado ? 'status-publicado' : 'status-rascunho'}">${p.publicado ? 'publicada' : 'oculta'}</span></td>
      <td><a class="btn btn-pequeno btn-sec" href="/painel/faq/perguntas/${p.id}">Editar</a></td>
    </tr>`).join('');
  return painelBase(ctx, {
    secao: 'faq',
    titulo: `Grupo ${grupo.nome}`,
    dica: `Edite o grupo e as perguntas vinculadas a ele.`,
    conteudo: `<datalist id="faq-subcategorias-sugeridas">${sugestoes}</datalist>
      <p class="muted"><a class="link-ouro" href="/painel/faq">← Voltar para FAQ</a></p>
      <div class="bloco-form">
        ${resumoErros(erros)}
        <form method="post" action="/painel/faq/grupos/${grupo.id}" novalidate>
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <div class="form-linha-3">
            <div class="campo">
              <label for="faq-grupo-nome-${grupo.id}">Nome do grupo</label>
              <input id="faq-grupo-nome-${grupo.id}" type="text" name="nome" value="${esc(vg.nome)}"${attrsCampo(erros, 'nome')}>
              ${erroDoCampo(erros, 'nome')}
            </div>
            <div class="campo">
              <label for="faq-grupo-ordem-${grupo.id}">Ordem</label>
              <input id="faq-grupo-ordem-${grupo.id}" type="number" name="ordem" min="0" step="1" value="${esc(vg.ordem)}"${attrsCampo(erros, 'ordem')}>
              ${erroDoCampo(erros, 'ordem')}
            </div>
            <div class="campo">
              <span class="rotulo">Publicação</span>
              <label class="check-inline" for="faq-grupo-publicado-${grupo.id}">
                <input id="faq-grupo-publicado-${grupo.id}" type="checkbox" name="publicado" value="1"${vg.publicado ? ' checked' : ''}>
                Publicado no site
              </label>
            </div>
          </div>
          <button class="btn btn-pequeno" type="submit">Salvar grupo</button>
        </form>
        <form method="post" action="/painel/faq/grupos/${grupo.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o grupo “${esc(grupo.nome)}”? As perguntas dele também serão removidas; não é possível desfazer.">
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir grupo</button>
        </form>
      </div>

      <h2 class="sec">Perguntas do grupo (${perguntas.length})</h2>
      <div class="tabela-wrap">
        <table class="tabela cms-lista">
          <thead><tr><th>Pergunta</th><th>Ordem</th><th>Situação</th><th>Ações</th></tr></thead>
          <tbody>${linhas || '<tr><td colspan="4">Nenhuma pergunta neste grupo ainda.</td></tr>'}</tbody>
        </table>
      </div>

      <div class="bloco-form faq-admin-nova-pergunta">
        <h3>Adicionar pergunta</h3>
        ${resumoErros(errosNova)}
        <form method="post" action="/painel/faq/perguntas" novalidate>
          ${camposPerguntaFaq({ p: { ...vn, grupo_id: grupo.id }, idPrefix: `nova-pergunta-${grupo.id}`, erros: errosNova, csrf: ctx.csrf, categorias, destinoObrigatorio: true })}
        </form>
      </div>`,
  });
}

export function renderPainelFaqSinonimosLista(ctx, {
  sinonimos = [],
  paginacao = null,
  erroFormulario = null,
} = {}) {
  const err = erroFormulario || null;
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const errNovo = err && err.id === null;
  const vn = errNovo ? err.valores : { sinonimo: '', termo: '' };
  const linhas = sinonimos.map((item) => `<tr>
      <td><b>“${esc(item.sinonimo)}” → “${esc(item.termo)}”</b></td>
      <td>${dataHoraPainel(item.atualizado_em || item.criado_em)}</td>
      <td><a class="btn btn-pequeno btn-sec" href="/painel/faq/sinonimos/${item.id}">Editar</a></td>
    </tr>`).join('');
  const conteudo = `<p class="muted"><a class="link-ouro" href="/painel/faq">← Voltar para FAQ</a></p>
    <div class="bloco-form">
      <h2>Nova palavra semelhante</h2>
      <p class="dica">Cadastre o jeito que o visitante costuma falar e aponte para o termo usado na base do chat.</p>
      ${errNovo ? resumoErros(err.erros) : ''}
      <form method="post" action="/painel/faq/sinonimos" novalidate>
        ${csrf}
        <div class="form-linha">
          <div class="campo">
            <label for="novo-sinonimo">Palavra do visitante (sinônimo)</label>
            <input id="novo-sinonimo" type="text" name="sinonimo" value="${esc(vn.sinonimo || '')}" placeholder="robo"${errNovo ? attrsCampo(err.erros, 'sinonimo') : ''}>
            ${errNovo ? erroDoCampo(err.erros, 'sinonimo') : ''}
          </div>
          <div class="campo">
            <label for="novo-sinonimo-termo">Termo da base</label>
            <input id="novo-sinonimo-termo" type="text" name="termo" value="${esc(vn.termo || '')}" placeholder="assistente"${errNovo ? attrsCampo(err.erros, 'termo') : ''}>
            ${errNovo ? erroDoCampo(err.erros, 'termo') : ''}
          </div>
        </div>
        <button class="btn btn-sec" type="submit">Adicionar vínculo</button>
      </form>
    </div>
    <h2 class="sec" id="faq-sinonimos">Palavras semelhantes cadastradas</h2>
    <div class="tabela-wrap">
      <table class="tabela cms-lista">
        <thead><tr><th>Vínculo</th><th>Atualizado em</th><th>Ações</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="3">Nenhuma palavra semelhante cadastrada ainda.</td></tr>'}</tbody>
      </table>
    </div>
    ${renderPaginacao(paginacao)}`;
  return painelBase(ctx, {
    secao: 'faq',
    titulo: 'Palavras semelhantes',
    dica: 'Listagem paginada dos vínculos entre palavras do visitante e termos da base do chat.',
    conteudo,
  });
}

export function renderPainelFaqSinonimoDetalhe(ctx, {
  sinonimo,
  erros = {},
  valores = null,
} = {}) {
  const v = valores || { sinonimo: sinonimo.sinonimo, termo: sinonimo.termo };
  return painelBase(ctx, {
    secao: 'faq',
    titulo: `Palavra semelhante #${sinonimo.id}`,
    dica: 'Edite ou exclua o vínculo de palavra semelhante.',
    conteudo: `<p class="muted"><a class="link-ouro" href="/painel/faq/sinonimos">← Voltar para palavras semelhantes</a></p>
      <div class="bloco-form">
        ${resumoErros(erros)}
        <form method="post" action="/painel/faq/sinonimos/${sinonimo.id}" novalidate>
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <div class="form-linha">
            <div class="campo">
              <label for="faq-sinonimo-${sinonimo.id}">Palavra do visitante (sinônimo)</label>
              <input id="faq-sinonimo-${sinonimo.id}" type="text" name="sinonimo" value="${esc(v.sinonimo || '')}"${attrsCampo(erros, 'sinonimo')}>
              ${erroDoCampo(erros, 'sinonimo')}
            </div>
            <div class="campo">
              <label for="faq-sinonimo-termo-${sinonimo.id}">Termo da base</label>
              <input id="faq-sinonimo-termo-${sinonimo.id}" type="text" name="termo" value="${esc(v.termo || '')}"${attrsCampo(erros, 'termo')}>
              ${erroDoCampo(erros, 'termo')}
            </div>
          </div>
          <div class="faq-admin-acoes">
            <span class="muted">“${esc(sinonimo.sinonimo)}” → “${esc(sinonimo.termo)}”</span>
            <button class="btn btn-pequeno btn-sec" type="submit">Salvar vínculo</button>
          </div>
        </form>
        <form method="post" action="/painel/faq/sinonimos/${sinonimo.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o vínculo “${esc(sinonimo.sinonimo)}” → “${esc(sinonimo.termo)}”? Não é possível desfazer.">
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir vínculo</button>
        </form>
      </div>`,
  });
}

function formVariacaoFaq(ctx, item, perguntasFaq = []) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const selectId = `variacao-pergunta-${item.ids[0]}`;
  const opcoes = perguntasFaq
    .map((p) => `<option value="${p.id}">#${p.id} — ${esc(p.pergunta)}${p.grupo_nome ? ` (${esc(p.grupo_nome)})` : ''}</option>`)
    .join('');
  return `<form method="post" action="/painel/faq/sem-resposta/variacao" class="faq-variacao-form">
    ${csrf}
    <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
    <label class="sr-only" for="${selectId}">Pergunta do FAQ que já responde a redação “${esc(item.pergunta)}”</label>
    <select id="${selectId}" name="pergunta_id" required${perguntasFaq.length === 0 ? ' disabled' : ''}>
      <option value="">É variação de…</option>
      ${opcoes}
    </select>
    <button class="btn btn-pequeno btn-sec" type="submit"${perguntasFaq.length === 0 ? ' disabled' : ''}>É variação de…</button>
  </form>`;
}

export function renderPainelFaqSemRespostaLista(ctx, {
  semResposta = [],
  paginacao = null,
  retencaoDias = 90,
  perguntasFaq = [],
} = {}) {
  const csrf = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">`;
  const conteudo = `<p class="muted"><a class="link-ouro" href="/painel/faq">← Voltar para FAQ</a></p>
    <h2 class="sec" id="faq-sem-resposta">Perguntas sem resposta</h2>
    <div class="bloco-form">
      <p class="dica">Perguntas que o chat respondeu com “não sei”, guardadas só pelo texto e sem identificar o visitante, por até ${Number(retencaoDias) || 90} dias. Use-as para criar uma pergunta nova no FAQ ou um vínculo em Palavras semelhantes. Perguntas revisadas, excluídas ou vencidas são limpas.</p>
      ${
        semResposta
          .map(
            (item) => `<div class="faq-admin-pergunta" id="sem-resposta-${item.ids[0]}">
              <p><strong>${esc(item.pergunta)}</strong></p>
              <p class="muted">Última vez: ${esc(dataHoraPainel(item.ultima_em))} · ${item.vezes} ${item.vezes === 1 ? 'vez' : 'vezes'} (tema parecido) · Origem: ${esc(item.origem || 'blog')}</p>
              ${item.perguntas.length > 1
                ? `<details class="faq-variacoes"><summary>Variações (${item.perguntas.length})</summary><ul>${item.perguntas.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></details>`
                : ''}
              <div class="faq-admin-acoes">
                <form method="post" action="/painel/faq/sem-resposta/revisar" data-confirm="Marcar a pergunta sem resposta “${esc(item.pergunta)}” como revisada e limpar? Não é possível desfazer.">
                  ${csrf}
                  <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                  <button class="btn btn-pequeno btn-sec" type="submit">Já revisada (limpar)</button>
                </form>
                ${formVariacaoFaq(ctx, item, perguntasFaq)}
                <form method="post" action="/painel/faq/sem-resposta/excluir" class="faq-admin-excluir" data-confirm="Excluir a pergunta sem resposta “${esc(item.pergunta)}”${item.ids.length > 1 ? ` e mais ${item.ids.length - 1} ${item.ids.length - 1 === 1 ? 'variação' : 'variações'}` : ''}? Não é possível desfazer.">
                  ${csrf}
                  <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                  <button class="btn btn-pequeno btn-perigo" type="submit">Excluir</button>
                </form>
              </div>
            </div>`,
          )
          .join('') || '<p class="muted">Nenhuma pergunta sem resposta guardada.</p>'
      }
    </div>
    ${renderPaginacao(paginacao)}`;
  return painelBase(ctx, {
    secao: 'faq',
    titulo: 'Perguntas sem resposta',
    dica: 'Listagem paginada das perguntas do chat que ainda não têm resposta na base.',
    conteudo,
  });
}
