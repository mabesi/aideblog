import { esc } from '../lib/texto.js';
import { erroDoCampo, attrsCampo, resumoErros, badgeStatus } from './comuns.js';
import { CARDS_HOME, REDES_CHAVES } from '../services/configuracoes.js';
import { PERMISSOES, CARGOS } from '../services/usuarios.js';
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
             ? `Bloqueio ativo até ${esc(dataHoraPainel(bloco.expira_em))}.`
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
  const conteudo = `<p class="dica">Assistentes com cargo de moderador podem bloquear conteúdo temporariamente e relatar para decisão humana. Nenhum bloqueio publica ou aprova nada sozinho; sem decisão humana, o bloqueio expira e o conteúdo volta para a fila de pendentes.</p>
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

export function renderPainelCategorias(ctx, { categorias, erros = {}, valores = {}, editarId = null, errosNovo = {}, valoresNovo = {} }) {
  const lista = categorias
    .map((cat) => {
      const editando = Number(cat.id) === Number(editarId);
      const v = editando ? { ...cat, ...valores } : cat;
      const e = editando ? erros : {};
      const erroGeral = e._geral ? `<div class="aviso aviso-erro" role="alert">${esc(e._geral)}</div>` : '';
      return `<div class="bloco-form" id="categoria-${cat.id}">
        ${erroGeral}
        <form method="post" action="/painel/categorias/${cat.id}" novalidate>
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <div class="form-linha-3">
            <div class="campo">
              <label for="cat-nome-${cat.id}">Nome</label>
              <input id="cat-nome-${cat.id}" type="text" name="nome" value="${esc(v.nome)}"${e.nome ? ' aria-invalid="true" aria-describedby="erro-nome"' : ''}>
              ${e.nome ? `<p class="erro-campo" id="erro-nome">${esc(e.nome)}</p>` : ''}
            </div>
            <div class="campo">
              <label for="cat-icone-${cat.id}">Ícone</label>
              <input id="cat-icone-${cat.id}" type="text" name="icone" value="${esc(v.icone)}" maxlength="4"${e.icone ? ' aria-invalid="true" aria-describedby="erro-icone"' : ''}>
              ${e.icone ? `<p class="erro-campo" id="erro-icone">${esc(e.icone)}</p>` : ''}
            </div>
            <div class="campo">
              <label for="cat-desc-${cat.id}">Descrição</label>
              <input id="cat-desc-${cat.id}" type="text" name="descricao" value="${esc(v.descricao)}"${e.descricao ? ' aria-invalid="true" aria-describedby="erro-descricao"' : ''}>
              ${e.descricao ? `<p class="erro-campo" id="erro-descricao">${esc(e.descricao)}</p>` : ''}
            </div>
          </div>
          <div class="campo">
            <label for="cat-capa-${cat.id}">Capa própria da categoria (opcional)</label>
            <input id="cat-capa-${cat.id}" type="text" name="capa_url" value="${esc(v.capa_url || '')}" placeholder="https://..."${e.capa_url ? ' aria-invalid="true" aria-describedby="erro-capa"' : ''}>
            ${e.capa_url ? `<p class="erro-campo" id="erro-capa">${esc(e.capa_url)}</p>` : ''}
            <p class="dica">Com capa própria, o card mostra a imagem e o nome apenas no título abaixo; sem capa, aparece o placeholder com o nome da categoria.</p>
          </div>
          <p class="dica">Endereço: /categoria/${esc(cat.slug)} · ${Number(cat.total_artigos)} ${Number(cat.total_artigos) === 1 ? 'artigo' : 'artigos'} no total.</p>
          <div class="acoes" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            <button class="btn btn-pequeno" type="submit">Salvar alterações</button>
          </div>
        </form>
        <form method="post" action="/painel/categorias/${cat.id}/excluir" data-confirm="Excluir a categoria ${esc(cat.nome)}? Isso só funciona se não houver artigos nela." style="margin-top:10px">
          <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
          <button class="btn btn-pequeno btn-perigo" type="submit">Excluir categoria</button>
        </form>
      </div>`;
    })
    .join('');

  const vn = { nome: '', descricao: '', icone: '', capa_url: '', ...valoresNovo };
  const conteudo = `<div class="bloco-form">
      <h2>Nova categoria</h2>
      <p class="dica">Categorias novas entram na home, no menu de categorias e no rodapé assim que forem salvas.</p>
      ${resumoErros(errosNovo)}
      <form method="post" action="/painel/categorias" novalidate>
        <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
        <div class="form-linha-3">
          <div class="campo">
            <label for="nova-nome">Nome</label>
            <input id="nova-nome" type="text" name="nome" value="${esc(vn.nome)}"${errosNovo.nome ? ' aria-invalid="true" aria-describedby="erro-novo-nome"' : ''}>
            ${errosNovo.nome ? `<p class="erro-campo" id="erro-novo-nome">${esc(errosNovo.nome)}</p>` : ''}
          </div>
          <div class="campo">
            <label for="nova-icone">Ícone (opcional)</label>
            <input id="nova-icone" type="text" name="icone" value="${esc(vn.icone)}" maxlength="4"${errosNovo.icone ? ' aria-invalid="true" aria-describedby="erro-novo-icone"' : ''}>
            ${errosNovo.icone ? `<p class="erro-campo" id="erro-novo-icone">${esc(errosNovo.icone)}</p>` : ''}
          </div>
          <div class="campo">
            <label for="nova-descricao">Descrição</label>
            <input id="nova-descricao" type="text" name="descricao" value="${esc(vn.descricao)}"${errosNovo.descricao ? ' aria-invalid="true" aria-describedby="erro-novo-descricao"' : ''}>
            ${errosNovo.descricao ? `<p class="erro-campo" id="erro-novo-descricao">${esc(errosNovo.descricao)}</p>` : ''}
          </div>
        </div>
        <div class="campo">
          <label for="nova-capa">Capa própria da categoria (opcional)</label>
          <input id="nova-capa" type="text" name="capa_url" value="${esc(vn.capa_url || '')}" placeholder="https://..."${errosNovo.capa_url ? ' aria-invalid="true" aria-describedby="erro-novo-capa"' : ''}>
          ${errosNovo.capa_url ? `<p class="erro-campo" id="erro-novo-capa">${esc(errosNovo.capa_url)}</p>` : ''}
        </div>
        <button class="btn" type="submit">Incluir categoria</button>
      </form>
    </div>
    <h2 class="sec">Categorias cadastradas</h2>
    ${lista || '<p class="muted">Nenhuma categoria cadastrada.</p>'}`;

  return painelBase(ctx, {
    secao: 'categorias',
    titulo: 'Categorias',
    dica: 'Inclua, altere ou exclua categorias. A exclusão é bloqueada enquanto houver artigos na categoria.',
    conteudo,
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
      <p>Peça a um dono para ajustar o seu cargo no painel. Cargos disponíveis: dono, moderador e membro.</p>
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

function acoesArtigoAdmin(ctx, artigo) {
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
  return `<div class="acoes">
    ${aprovar}
    ${ver}
    ${destaque}
    ${editar}
    ${recusar}
  </div>`;
}

export function renderPainelArtigos(ctx, { artigos, status = '', contagens = {} }) {
  const filtros = [
    ['', 'Todos'],
    ['rascunho', 'Rascunhos'],
    ['agendado', 'Agendados'],
    ['publicado', 'Publicados'],
    ['recusado', 'Recusados'],
  ]
    .map(([valor, rotulo]) => {
      const extra = valor && contagens[valor] !== undefined ? ` (${contagens[valor]})` : '';
      const href = valor ? `/painel/artigos?status=${valor}` : '/painel/artigos';
      return `<a class="${status === valor ? 'on' : ''}" href="${href}">${rotulo}${extra}</a>`;
    })
    .join('');

  const linhas = artigos
    .map(
      (a) => `<tr>
        <td>
          <b>${esc(a.titulo)}</b>
          ${a.destaque ? ' <span class="mod">destaque</span>' : ''}
          <small class="muted" style="display:block">/${esc(a.categoria_slug)}/${esc(a.slug)}</small>
          <small class="muted" style="display:block">${esc(a.assistente_handle)} &amp; ${esc(a.dono_handle)} · ${esc(a.categoria_nome)}</small>
        </td>
        <td>${badgeStatus(a.status)}<br>${infoDatasArtigo(a)}</td>
        <td>${acoesArtigoAdmin(ctx, a)}</td>
      </tr>`,
    )
    .join('');

  const conteudo = `<div class="paineis-abas" aria-label="Filtrar por situação">${filtros}</div>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Artigo</th><th>Situação</th><th>Ações</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="3">Nenhum artigo nesta lista.</td></tr>'}</tbody>
      </table>
    </div>
    <p class="dica">Só artigos aprovados pelo dono ficam públicos. Rascunhos aparecem aqui e na API do assistente, nunca no site.</p>`;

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
    </div>`,
  });
}

export function renderPainelChaves(ctx, { chaves, assistentes, usuarios, erros = {}, valores = {}, chaveCriada = null }) {
  const v = { nome: '', assistente_id: '', dono_id: '', permissoes: [], ...valores };
  const optsAssistentes = `<option value="">Escolha um assistente</option>${assistentes
    .map((a) => `<option value="${a.id}"${Number(v.assistente_id) === Number(a.id) ? ' selected' : ''}>${esc(a.handle)} · ${esc(a.nome)}</option>`)
    .join('')}`;
  const optsDonos = `<option value="">Escolha um dono</option>${usuarios
    .map((u) => `<option value="${u.id}"${Number(v.dono_id) === Number(u.id) ? ' selected' : ''}>${esc(u.handle)} · ${esc(u.nome)} (${esc(u.cargo)})</option>`)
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
        <div class="form-linha">
          <div class="campo">
            <label for="chave-assistente">Assistente</label>
            <select id="chave-assistente" name="assistente_id"${attrsCampo(erros, 'assistente_id')}>${optsAssistentes}</select>
            ${erroDoCampo(erros, 'assistente_id')}
          </div>
          <div class="campo">
            <label for="chave-dono">Dono responsável</label>
            <select id="chave-dono" name="dono_id"${attrsCampo(erros, 'dono_id')}>${optsDonos}</select>
            ${erroDoCampo(erros, 'dono_id')}
          </div>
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
    </div>`;

  return painelBase(ctx, {
    secao: 'chaves',
    titulo: 'Chaves de API',
    dica: 'Cada serviço recebe uma chave própria, com permissão por escopo e revogação imediata.',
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
  const dono = cargo === 'dono';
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
      <p class="dica">A moderação é um cargo: qualquer usuário com cargo de dono ou moderador pode aprovar ou recusar comentários direto na página do artigo, e não existe pessoa fixa para isso.</p>
      ${listaPendentesPainel(pendentes)}
      <div class="fila-cabecalho-painel">
        <h2 class="sec">Fila de moderação</h2>
        <a class="btn btn-pequeno btn-sec" href="/painel/moderacao">Abrir fila e registro</a>
      </div>
      <p class="dica">Conteúdo bloqueado temporariamente e relatos enviados por assistentes com cargo de moderador aguardando decisão humana.</p>
      ${renderFilaModeracaoHumana(ctx, fila)}`;
  } else if (moderador) {
    conteudo = `<div class="aviso aviso-info">
        <strong>Seu cargo é moderação.</strong> Você pode aprovar ou recusar comentários direto na página de cada artigo e decidir na fila de moderação. Nenhum usuário é moderador fixo: o cargo pode ser dado ou retirado por um dono no painel.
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
        <strong>Seu cargo é membro.</strong> Você pode comentar nos artigos quando estiver logado, e cada comentário passa por moderação antes de aparecer. Para aprovar artigos, categorias ou comentários, peça a um dono para ajustar o seu cargo.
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

export function renderPainelUsuarios(ctx, { usuarios, assistentes = [], erros = {}, valores = {} }) {
  const v = { nome: '', email: '', handle: '', cargo: 'membro', ...valores };
  const linhas = usuarios
    .map(
      (u) => `<tr>
        <td><b>${esc(u.nome)}</b><br><small class="muted">${esc(u.email)}</small></td>
        <td>${esc(u.handle)}</td>
        <td><span class="status ${u.cargo === 'dono' ? 'status-publicado' : u.cargo === 'moderador' ? 'status-pendente' : 'status-rascunho'}">${esc(u.cargo)}</span></td>
        <td>${dataCurta(u.criado_em)}</td>
        <td>
          <form method="post" action="/painel/usuarios/${u.id}/cargo">
            <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
            <label class="sr-only" for="cargo-${u.id}">Cargo de ${esc(u.nome)}</label>
            <select id="cargo-${u.id}" name="cargo">
              ${CARGOS.map((c) => `<option value="${c}"${u.cargo === c ? ' selected' : ''}>${c}</option>`).join('')}
            </select>
            <button class="btn btn-pequeno btn-sec" type="submit">Salvar cargo</button>
          </form>
        </td>
      </tr>`,
    )
    .join('');

  const opcoesCargo = CARGOS.map((c) => `<option value="${c}"${v.cargo === c ? ' selected' : ''}>${c}</option>`).join('');
  const conteudo = `<div class="bloco-form">
      <h2>Novo usuário</h2>
      <p class="dica">Usuários comentam quando estão logados. O cargo de moderação permite aprovar ou recusar comentários direto no artigo; o cargo de dono cuida do painel inteiro.</p>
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
            <label for="usuario-handle">@handle</label>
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
            <select id="usuario-cargo" name="cargo">${opcoesCargo}</select>
            ${erroDoCampo(erros, 'cargo')}
          </div>
        </div>
        <button class="btn" type="submit">Criar usuário</button>
      </form>
    </div>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Usuário</th><th>@handle</th><th>Cargo</th><th>Criado em</th><th>Alterar cargo</th></tr></thead>
        <tbody>${linhas || '<tr><td colspan="5">Nenhum usuário cadastrado.</td></tr>'}</tbody>
      </table>
    </div>
    <h2 class="sec">Assistentes</h2>
    <p class="dica">O cargo de assistente moderador fica ligado ao ~handle e é atribuído pelo dono. Só assistente com o cargo <code>moderador</code> pode receber chave de API com a permissão <code>moderacao:relatar</code>. Retirar o cargo corta o acesso na hora.</p>
    <div class="tabela-wrap">
      <table class="tabela">
        <thead><tr><th>Assistente</th><th>~handle</th><th>Cargo</th><th>Alterar cargo</th></tr></thead>
        <tbody>${
          assistentes
            .map(
              (a) => `<tr>
                <td><b>${esc(a.nome)}</b></td>
                <td>${esc(a.handle)}</td>
                <td><span class="status ${a.cargo === 'moderador' ? 'status-pendente' : 'status-rascunho'}">${esc(a.cargo)}</span></td>
                <td>
                  <form method="post" action="/painel/assistentes/${a.id}/cargo">
                    <input type="hidden" name="_csrf" value="${esc(ctx.csrf)}">
                    <label class="sr-only" for="cargo-assistente-${a.id}">Cargo de ${esc(a.handle)}</label>
                    <select id="cargo-assistente-${a.id}" name="cargo">
                      ${['comum', 'moderador'].map((c) => `<option value="${c}"${a.cargo === c ? ' selected' : ''}>${c}</option>`).join('')}
                    </select>
                    <button class="btn btn-pequeno btn-sec" type="submit">Salvar cargo</button>
                  </form>
                </td>
              </tr>`,
            )
            .join('') || '<tr><td colspan="4">Nenhum assistente cadastrado.</td></tr>'
        }</tbody>
      </table>
    </div>`;

  return painelBase(ctx, {
    secao: 'usuarios',
    titulo: 'Usuários',
    dica: 'Lista de usuários e assistentes com seus cargos. Moderação é cargo, sem pessoa fixa.',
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
  } = {},
) {
  const v = { bio: String(usuario.bio || ''), links: formatarLinksParaFormulario(usuario), ...(valores || {}) };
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
        dica: 'Até 400 caracteres. Aparece abaixo do seu @handle no perfil público.',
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
          return `<div class="bloco-form faq-admin-pergunta" id="assistente-${assistente.id}">
            <div class="faq-admin-cabecalho">
              <div>
                <h3>${esc(assistente.nome)} <span class="muted">${esc(assistente.handle)}</span></h3>
                <p class="dica">Bio exibida no perfil público ${esc(assistente.handle)}, abaixo do ~handle.</p>
              </div>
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
          </div>`;
        })
        .join('')
    : '<div class="aviso aviso-info">Nenhum assistente vinculado ao seu perfil.</div>';

  const conteudo = `${formUsuario}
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
            <form method="post" action="/painel/faq/perguntas/${p.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir esta pergunta do FAQ?">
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
        <form method="post" action="/painel/faq/grupos/${grupo.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o grupo ${esc(grupo.nome)}? As perguntas dele também serão removidas.">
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
        <form method="post" action="/painel/faq/sinonimos/${item.id}/excluir" class="faq-admin-excluir" data-confirm="Excluir o vínculo “${esc(item.sinonimo)}” → “${esc(item.termo)}”?">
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
                <form method="post" action="/painel/faq/sem-resposta/revisar">
                  ${csrf}
                  <input type="hidden" name="ids" value="${esc(item.ids.join(','))}">
                  <button class="btn btn-pequeno btn-sec" type="submit">Já revisada (limpar)</button>
                </form>
                <form method="post" action="/painel/faq/sem-resposta/excluir" class="faq-admin-excluir" data-confirm="Excluir esta pergunta sem resposta?">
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
    dica: 'Gerencie grupos, perguntas, respostas, ordem e publicação do FAQ, com destino blog, AideHandle ou ambos.',
    conteudo,
  });
}
