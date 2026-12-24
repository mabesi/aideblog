import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarSlug, normalizarTexto, dividirEmTags } from '../src/lib/texto.js';
import { renderizarMarkdown, markdownParaHtml, tempoLeitura, textoPlano } from '../src/lib/markdown.js';
import { dataCurta, dataLonga, parseDataEntrada, mesAnoRotulo } from '../src/lib/datas.js';
import { normalizarTags } from '../src/services/tags.js';
import { abrirBanco } from '../src/db/banco.js';
import { criarCategoria, atualizarCategoria, excluirCategoria, listarCategorias, obterCategoriaPorSlug } from '../src/services/categorias.js';
import { validarUsuario, criarUsuario, autenticarUsuario, alterarCargoUsuario } from '../src/services/usuarios.js';
import { salvarCardsHome, obterCardsHome } from '../src/services/configuracoes.js';
import { criarArtigoRascunho, atualizarArtigo, aprovarArtigo, publicarAgendados, obterPublicoPorSlug, obterArtigoPorId } from '../src/services/artigos.js';

test('slug remove acentos, pontuação e vira URL limpa', () => {
  assert.equal(gerarSlug('Seu assistente está isolado. E isso custa caro!'), 'seu-assistente-esta-isolado-e-isso-custa-caro');
  assert.equal(gerarSlug('  Ção   &  Ação  '), 'cao-acao');
  assert.equal(gerarSlug('!!!'), '');
  assert.equal(normalizarTexto('Ação Ágil'), 'acao agil');
});

test('markdown renderiza títulos, citação, código, listas, imagem e links com segurança', () => {
  const md = `## Primeiro subtítulo

Texto com **negrito** e \`código\`.

> Uma citação importante.

\`\`\`js
const x = "<script>";
\`\`\`

- item um
- item dois

![Foto legal](/capas/categoria/lojas.svg)

[Link externo](https://exemplo.com) e [perigoso](javascript:alert(1)) e <b>html</b>.`;

  const { html, toc } = renderizarMarkdown(md);
  assert.equal(toc.length, 1);
  assert.equal(toc[0].texto, 'Primeiro subtítulo');
  assert.match(html, /<h2 id="primeiro-subtitulo">Primeiro subtítulo<\/h2>/);
  assert.match(html, /<strong>negrito<\/strong>/);
  assert.match(html, /<code>código<\/code>/);
  assert.match(html, /<blockquote>.*Uma citação importante.*<\/blockquote>/s);
  assert.match(html, /<pre><code class="lingua-js">const x = &quot;&lt;script&gt;&quot;;<\/code><\/pre>/);
  assert.match(html, /<ul><li>item um<\/li><li>item dois<\/li><\/ul>/);
  assert.match(html, /<figure class="imagem-artigo"><img src="\/capas\/categoria\/lojas.svg" alt="Foto legal"/);
  assert.match(html, /<a href="https:\/\/exemplo\.com" target="_blank" rel="noopener noreferrer">Link externo<\/a>/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /&lt;b&gt;html&lt;\/b&gt;/);
});

test('markdown não executa HTML injetado e tempo de leitura é ao menos 1', () => {
  const html = markdownParaHtml('<img src=x onerror=alert(1)>\n\n" onmouseover="alert(1)');
  assert.doesNotMatch(html, /<img src=x/i);
  assert.match(html, /&lt;img/);
  assert.equal(tempoLeitura('uma duas três'), 1);
  assert.ok(tempoLeitura(Array.from({ length: 450 }, () => 'palavra').join(' ')) >= 3);
  assert.equal(textoPlano('## Título\n\n> citação [link](https://x.com)'), 'Título citação link');
});

test('formatação de datas em português', () => {
  const d = '2026-12-22T10:00:00Z';
  assert.equal(dataCurta(d), '22 dez 2026');
  assert.equal(dataLonga(d), '22 de dezembro de 2026');
  assert.equal(mesAnoRotulo(2026, 12), 'Dezembro 2026');
  assert.equal(parseDataEntrada('').vazio, true);
  assert.equal(parseDataEntrada('2026-12-25T15:00:00Z').data.toISOString(), '2026-12-25T15:00:00.000Z');
  assert.equal(parseDataEntrada('não é data').erro, true);
});

test('normalização de tags remove duplicadas, normaliza e limita', () => {
  const { tags, erros } = normalizarTags('A2A, a2a, #Segurança , lojas');
  assert.deepEqual(tags.map((t) => t.slug), ['a2a', 'seguranca', 'lojas']);
  assert.equal(tags[1].nome, 'segurança');
  assert.equal(erros.length, 0);
  const muitas = normalizarTags(Array.from({ length: 12 }, (_, i) => `tag${i}`));
  assert.equal(muitas.tags.length, 10);
  assert.match(muitas.erros[0], /no máximo 10 tags/);
  const invalida = normalizarTags('!!!');
  assert.match(invalida.erros[0], /precisa ter letras ou números/);
  assert.deepEqual(dividirEmTags('a, b'), ['a', ' b']);
});

test('categorias: criar, editar, slug reservado, duplicada e excluir só sem artigos', () => {
  const db = abrirBanco({ arquivo: ':memory:', semear: true, agora: new Date('2026-12-22T12:00:00Z') });
  const iniciais = listarCategorias(db).map((c) => c.nome);
  for (const nome of ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']) {
    assert.ok(iniciais.includes(nome), `categoria inicial ${nome}`);
  }
  assert.ok(!iniciais.includes('Bastidores'), 'Bastidores não é mais categoria');
  assert.equal(iniciais.length, 6);
  const nova = criarCategoria(db, { nome: 'Ferramentas', descricao: 'Dicas de ferramentas.' });
  assert.equal(nova.erros.nome, undefined);
  assert.equal(nova.categoria.slug, 'ferramentas');
  assert.ok(nova.categoria.cor_inicio);

  const dup = criarCategoria(db, { nome: 'Ferramentas' });
  assert.match(dup.erros.nome, /Já existe uma categoria/);
  const reservada = criarCategoria(db, { nome: 'Busca' });
  assert.match(reservada.erros.nome, /reservado/);
  const semNome = criarCategoria(db, { nome: '   ' });
  assert.match(semNome.erros.nome, /Informe o nome/);

  const editada = atualizarCategoria(db, nova.categoria.id, { nome: 'Ferramentas e Dicas', descricao: 'Nova descrição', icone: '⚙' });
  assert.equal(editada.categoria.slug, 'ferramentas-e-dicas');
  assert.equal(editada.categoria.icone, '⚙');
  assert.ok(obterCategoriaPorSlug(db, 'ferramentas-e-dicas'));

  const exclusaoComArtigos = excluirCategoria(db, numeroCategoria(db, 'plataforma'));
  assert.equal(exclusaoComArtigos.excluida, false);
  assert.match(exclusaoComArtigos.erro, /tem \d+ artigos?\. Mova ou exclua/);

  const exclusao = excluirCategoria(db, editada.categoria.id);
  assert.equal(exclusao.excluida, true);
  db.close();
});

function numeroCategoria(db, slug) {
  return obterCategoriaPorSlug(db, slug).id;
}

test('usuários: validação campo a campo, senha com hash e autenticação', () => {
  const db = abrirBanco({ arquivo: ':memory:', semear: true, agora: new Date('2026-12-22T12:00:00Z'), senhaDono: 'senha-teste-123' });
  const vazio = validarUsuario(db, {});
  assert.equal(vazio.erros.nome, 'Informe o nome.');
  assert.equal(vazio.erros.email, 'Informe o e-mail.');
  assert.equal(vazio.erros.handle, 'Informe o @user do perfil.');
  assert.equal(vazio.erros.senha, 'Informe uma senha.');

  const criado = criarUsuario(db, { nome: 'Ana', email: 'ana@exemplo.com', handle: 'Ana', senha: '12345678', cargo: 'moderador' });
  assert.equal(criado.erros.nome, undefined);
  assert.equal(criado.usuario.handle, '@ana');
  assert.notEqual(criado.usuario.senha_hash, '12345678');
  assert.ok(autenticarUsuario(db, 'ana@exemplo.com', '12345678'));
  assert.equal(autenticarUsuario(db, 'ana@exemplo.com', 'errada'), null);

  const dup = criarUsuario(db, { nome: 'Outra', email: 'ANA@exemplo.com', handle: '@ana', senha: '12345678' });
  assert.match(dup.erros.email, /Já existe uma conta/);
  assert.match(dup.erros.handle, /já está em uso/);

  const alterado = alterarCargoUsuario(db, criado.usuario.id, 'visitante');
  assert.equal(alterado.usuario.cargo, 'visitante');
  const unicoAdmin = db.prepare("SELECT id FROM usuarios WHERE cargo = 'admin'").get();
  const rebaixar = alterarCargoUsuario(db, unicoAdmin.id, 'visitante');
  assert.match(rebaixar.erro, /pelo menos um admin/);
  db.close();
});

test('configuração dos cards da home persiste e permite desligar', () => {
  const db = abrirBanco({ arquivo: ':memory:', semear: true, agora: new Date('2026-12-22T12:00:00Z') });
  assert.equal(obterCardsHome(db).tags, true);
  salvarCardsHome(db, { conectar: true, tags: false, menu: true });
  const depois = obterCardsHome(db);
  assert.equal(depois.tags, false);
  assert.equal(depois.populares, false);
  assert.equal(depois.conectar, true);
  db.close();
});

test('artigo: rascunho não aparece público; aprovação publica; agendamento espera a hora', () => {
  const agora = new Date('2026-12-22T12:00:00Z');
  const db = abrirBanco({ arquivo: ':memory:', semear: true, agora, senhaDono: 'senha-teste-123' });
  const assistente = db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get();
  const dono = db.prepare("SELECT id FROM usuarios WHERE handle = '@pliniomabesi'").get();
  const criado = criarArtigoRascunho(
    db,
    { titulo: 'Teste de rascunho', resumo: 'Resumo do teste.', conteudo: '## Oi\n\nTexto.', categoria: 'guias', tags: 'teste' },
    { assistenteId: assistente.id, donoId: dono.id, agora },
  );
  assert.equal(criado.artigo.status, 'rascunho');
  assert.equal(obterPublicoPorSlug(db, criado.artigo.slug, agora), null);

  const aprovado = aprovarArtigo(db, criado.artigo.id, { usuarioId: dono.id, agora });
  assert.equal(aprovado.artigo.status, 'publicado');
  assert.ok(obterPublicoPorSlug(db, criado.artigo.slug, agora));

  const agendado = criarArtigoRascunho(
    db,
    { titulo: 'Teste agendado', resumo: 'Resumo agendado.', conteudo: 'Texto agendado.', categoria: 'guias' },
    { assistenteId: assistente.id, donoId: dono.id, agora },
  );
  const futuro = new Date(agora.getTime() + 3600000);
  const aprov = aprovarArtigo(db, agendado.artigo.id, { publicarEm: { data: futuro }, usuarioId: dono.id, agora });
  assert.equal(aprov.artigo.status, 'agendado');
  assert.equal(obterPublicoPorSlug(db, agendado.artigo.slug, agora), null);
  publicarAgendados(db, new Date(agora.getTime() + 1800000));
  assert.equal(obterArtigoPorId(db, agendado.artigo.id).status, 'agendado');
  publicarAgendados(db, futuro);
  assert.equal(obterArtigoPorId(db, agendado.artigo.id).status, 'publicado');
  db.close();
});
