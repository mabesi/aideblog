import { esc } from '../lib/texto.js';
import { erroDoCampo, attrsCampo, resumoErros, badgeStatus } from './comuns.js';
import { CARDS_HOME } from '../services/configuracoes.js';
import { PERMISSOES } from '../services/usuarios.js';
import { isoParaInputDateTime, dataHoraPainel, dataCurta } from '../lib/datas.js';

const ABAS = [
  { chave: 'artigos', nome: 'Artigos', href: '/painel/artigos' },
  { chave: 'categorias', nome: 'Categorias', href: '/painel/categorias' },
  { chave: 'destaques', nome: 'Destaques', href: '/painel/destaques' },
  { chave: 'usuarios', nome: 'Usuários', href: '/painel/usuarios' },
  { chave: 'cards', nome: 'Cards da home', href: '/painel/cards' },
  { chave: 'chaves', nome: 'Chaves de API', href: '/painel/chaves' },
];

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

  const vn = { nome: '', descricao: '', icone: '', ...valoresNovo };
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

  const abas = [
    { chave: 'artigos', nome: 'Artigos', href: '/painel/artigos' },
    { chave: 'categorias', nome: 'Categorias', href: '/painel/categorias' },
    { chave: 'destaques', nome: 'Destaques', href: '/painel/destaques' },
    { chave: 'usuarios', nome: 'Usuários', href: '/painel/usuarios' },
    { chave: 'cards', nome: 'Cards da home', href: '/painel/cards' },
    { chave: 'chaves', nome: 'Chaves de API', href: '/painel/chaves' },
  ];
  return painelBase(ctx, {
    secao: 'artigos',
    titulo: 'Artigos',
    dica: 'Aprove rascunhos, agende a publicação por data e hora, edite textos publicados e marque destaques.',
    conteudo,
    abas,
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
          <p class="dica">Subtítulos com ##, citação com &gt;, código entre crases triplas, imagens com ![descrição](endereço).</p>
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
