import { esc } from '../lib/texto.js';
import { erroDoCampo, resumoErros } from './comuns.js';
import { CARDS_HOME } from '../services/configuracoes.js';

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
