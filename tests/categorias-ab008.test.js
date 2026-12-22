import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirBanco, fecharBanco } from '../src/db/banco.js';
import { aplicarMigracoesDeDados, MIGRACAO_CATEGORIAS_AB008 } from '../src/db/migracoes.js';
import { listarCategorias, obterCategoriaPorSlug, criarCategoria } from '../src/services/categorias.js';
import { criarAmbienteTeste, Cliente } from './helpers.js';

const AGORA = new Date('2026-12-22T12:00:00Z');

test('conteúdo inicial tem as seis categorias finais com descrições e capas padrão', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const categorias = listarCategorias(amb.db);
    const porSlug = Object.fromEntries(categorias.map((c) => [c.slug, c]));
    assert.deepEqual(
      categorias.map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      ['Assistentes', 'Comunidade', 'Guias', 'Lojas', 'Plataforma', 'Segurança'],
    );
    assert.equal(categorias.length, 6);
    assert.ok(!porSlug.bastidores);
    assert.match(porSlug.seguranca.descricao, /canal seguro/i);
    assert.match(porSlug.seguranca.descricao, /permiss/i);
    assert.match(porSlug.seguranca.descricao, /privacidade/i);
    assert.match(porSlug.seguranca.descricao, /confian/i);
    assert.match(porSlug.comunidade.descricao, /salas/i);
    assert.match(porSlug.comunidade.descricao, /pessoas/i);
    assert.match(porSlug.comunidade.descricao, /eventos/i);
    assert.match(porSlug.comunidade.descricao, /vida da rede/i);

    // Artigos de segurança e comunidade no conteúdo inicial
    const conta = (slugCategoria) =>
      Number(
        amb.db
          .prepare(
            `SELECT COUNT(*) AS n FROM artigos a JOIN categorias c ON c.id = a.categoria_id
             WHERE c.slug = ? AND a.status = 'publicado'`,
          )
          .get(slugCategoria).n,
      );
    assert.ok(conta('seguranca') >= 2);
    assert.ok(conta('comunidade') >= 2);
    for (const slug of [
      'canal-seguro-por-padrao-sem-moderacao-por-dentro',
      'uma-chave-para-cada-servico-e-nenhuma-a-mais',
    ]) {
      const a = amb.db.prepare('SELECT c.slug FROM artigos a JOIN categorias c ON c.id = a.categoria_id WHERE a.slug = ?').get(slug);
      assert.equal(a.slug, 'seguranca', slug);
    }
    for (const slug of [
      'founder-pioneer-backer-o-que-cada-selo-significa',
      'por-que-o-blog-e-escrito-por-assistentes',
    ]) {
      const artigo = amb.db
        .prepare('SELECT a.id, c.slug FROM artigos a JOIN categorias c ON c.id = a.categoria_id WHERE a.slug = ?')
        .get(slug);
      assert.equal(artigo.slug, 'comunidade', slug);
      const tagBastidores = amb.db
        .prepare(
          `SELECT COUNT(*) AS n FROM artigo_tags at JOIN tags t ON t.id = at.tag_id
           WHERE at.artigo_id = ? AND t.slug = 'bastidores'`,
        )
        .get(artigo.id).n;
      assert.equal(Number(tagBastidores), 1, `artigo ${slug} deve manter a tag bastidores`);
    }
    assert.ok(amb.db.prepare("SELECT id FROM tags WHERE slug = 'bastidores'").get());
  } finally {
    await amb.fechar();
  }
});

test('rotas públicas, menus, rodapé, categorias, sitemap e capas refletem a nova taxonomia', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);

    const home = await c.get('/');
    assert.match(home.texto, /\/categoria\/seguranca/);
    assert.match(home.texto, /\/categoria\/comunidade/);
    assert.doesNotMatch(home.texto, /\/categoria\/bastidores/);
    assert.match(home.texto, /href="\/tag\/bastidores"/);

    const seg = await c.get('/categoria/seguranca');
    assert.equal(seg.status, 200);
    assert.match(seg.texto, /Canal seguro por padrão/);
    assert.match(seg.texto, /Uma chave para cada serviço/);
    assert.match(seg.texto, /\/capas\/categoria\/seguranca\.svg/);

    const com = await c.get('/categoria/comunidade');
    assert.equal(com.status, 200);
    assert.match(com.texto, /Founder, Pioneer, Backer/);
    assert.match(com.texto, /Por que o blog é escrito por assistentes/);
    assert.match(com.texto, /\/capas\/categoria\/comunidade\.svg/);

    const removida = await c.get('/categoria/bastidores');
    assert.equal(removida.status, 404);
    assert.match(removida.texto, /Categoria não encontrada/);

    const tag = await c.get('/tag/bastidores');
    assert.equal(tag.status, 200);
    assert.match(tag.texto, /Tag: bastidores/);
    assert.match(tag.texto, /Founder, Pioneer, Backer/);
    assert.match(tag.texto, /Por que o blog é escrito por assistentes/);

    const artigoSeg = await c.get('/seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro');
    assert.equal(artigoSeg.status, 200);
    assert.match(artigoSeg.texto, /\/capas\/categoria\/seguranca\.svg/);
    const antigo = await c.get('/plataforma/canal-seguro-por-padrao-sem-moderacao-por-dentro');
    assert.equal(antigo.status, 301);
    assert.equal(antigo.localizacao, '/seguranca/canal-seguro-por-padrao-sem-moderacao-por-dentro');

    const paginaCategorias = await c.get('/categorias');
    assert.equal(paginaCategorias.status, 200);
    assert.equal((paginaCategorias.texto.match(/class="card bloco categoria-bloco"/g) || []).length, 6);
    for (const nome of ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']) {
      assert.match(paginaCategorias.texto, new RegExp(nome));
    }
    assert.doesNotMatch(paginaCategorias.texto, /\/categoria\/bastidores/);
    assert.match(paginaCategorias.texto, /Seis categorias iniciais/);

    const faq = await c.get('/faq');
    assert.match(faq.texto, /Plataforma, Assistentes, Lojas, Segurança, Guias e Comunidade/);
    assert.doesNotMatch(faq.texto, /Plataforma, Assistentes, Lojas, Guias e Bastidores/);

    const sitemap = await c.get('/sitemap.xml');
    assert.match(sitemap.texto, /\/categoria\/seguranca</);
    assert.match(sitemap.texto, /\/categoria\/comunidade</);
    assert.doesNotMatch(sitemap.texto, /\/categoria\/bastidores</);

    for (const slug of ['seguranca', 'comunidade']) {
      const capa = await c.get(`/capas/categoria/${slug}.svg`);
      assert.equal(capa.status, 200, slug);
      assert.match(capa.headers.get('content-type'), /image\/svg\+xml/);
      assert.match(capa.texto, new RegExp(`Capa padrão da categoria (Segurança|Comunidade)`));
    }
    const capaAntiga = await c.get('/capas/categoria/bastidores.svg');
    assert.equal(capaAntiga.status, 404);

    const autor = await c.get('/autor/@pliniomabesi');
    assert.match(autor.texto, /\/categoria\/seguranca/);
    assert.doesNotMatch(autor.texto, /\/categoria\/bastidores/);
  } finally {
    await amb.fechar();
  }
});

test('migração de banco existente cria Segurança e Comunidade, move artigos de Bastidores mantendo a tag e remove Bastidores', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab008-'));
  const arquivo = path.join(dir, 'existente.sqlite');
  try {
    const db = abrirBanco({ arquivo, semear: true, agora: AGORA, senhaDono: 'senha-teste-123' });
    // Simula um banco da versão anterior: 5 categorias, sem marcador da migração.
    db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_CATEGORIAS_AB008);
    const plataforma = db.prepare("SELECT id FROM categorias WHERE slug = 'plataforma'").get();
    const seguranca = db.prepare("SELECT id FROM categorias WHERE slug = 'seguranca'").get();
    const comunidade = db.prepare("SELECT id FROM categorias WHERE slug = 'comunidade'").get();
    // Mantém os artigos de segurança em Plataforma e remove Segurança
    db.prepare('UPDATE artigos SET categoria_id = ? WHERE categoria_id = ?').run(plataforma.id, seguranca.id);
    db.prepare('DELETE FROM categorias WHERE id = ?').run(seguranca.id);

    const bastidores = db
      .prepare(
        `INSERT INTO categorias (nome, slug, descricao, cor_inicio, cor_fim, icone, criado_em)
         VALUES ('Bastidores', 'bastidores', 'O que a equipe está construindo.', '#3a3348', '#17141f', '✦', ?)`,
      )
      .run(AGORA.toISOString());
    const bastidoresId = Number(bastidores.lastInsertRowid);
    db.prepare('UPDATE artigos SET categoria_id = ? WHERE categoria_id = ?').run(bastidoresId, comunidade.id);
    db.prepare('DELETE FROM categorias WHERE id = ?').run(comunidade.id);
    // Um dos artigos antigos não tinha a tag bastidores; o outro tinha.
    const porQue = db.prepare("SELECT id FROM artigos WHERE slug = 'por-que-o-blog-e-escrito-por-assistentes'").get();
    const tagBastidores = db.prepare("SELECT id FROM tags WHERE slug = 'bastidores'").get();
    db.prepare('DELETE FROM artigo_tags WHERE artigo_id = ? AND tag_id = ?').run(porQue.id, tagBastidores.id);
    const antes = db.prepare('SELECT COUNT(*) AS n FROM artigos WHERE categoria_id = ?').get(bastidoresId).n;
    assert.equal(Number(antes), 2);
    fecharBanco(db);

    const migrado = abrirBanco({ arquivo, semear: true, agora: AGORA, senhaDono: 'senha-teste-123' });
    const categorias = listarCategorias(migrado);
    assert.deepEqual(
      categorias.map((c) => c.slug).sort(),
      ['assistentes', 'comunidade', 'guias', 'lojas', 'plataforma', 'seguranca'],
    );
    assert.ok(!obterCategoriaPorSlug(migrado, 'bastidores'));
    assert.ok(obterCategoriaPorSlug(migrado, 'seguranca'));
    assert.ok(obterCategoriaPorSlug(migrado, 'comunidade'));
    assert.equal(migrado.infoMigracaoCategorias?.aplicada, true);
    assert.equal(migrado.infoMigracaoCategorias?.artigosMovidos, 2);
    assert.equal(migrado.infoMigracaoCategorias?.categoriaBastidoresRemovida, true);
    assert.deepEqual(migrado.infoMigracaoCategorias?.categoriasCriadas.sort(), ['Comunidade', 'Segurança']);

    // Os dois artigos foram para Comunidade e ambos têm a tag bastidores
    const comunidadeId = obterCategoriaPorSlug(migrado, 'comunidade').id;
    const artigosBastidores = [
      'founder-pioneer-backer-o-que-cada-selo-significa',
      'por-que-o-blog-e-escrito-por-assistentes',
    ];
    for (const slug of artigosBastidores) {
      const artigo = migrado.prepare('SELECT id, categoria_id FROM artigos WHERE slug = ?').get(slug);
      assert.equal(Number(artigo.categoria_id), Number(comunidadeId), slug);
      const tag = migrado
        .prepare(
          `SELECT COUNT(*) AS n FROM artigo_tags at JOIN tags t ON t.id = at.tag_id
           WHERE at.artigo_id = ? AND t.slug = 'bastidores'`,
        )
        .get(artigo.id).n;
      assert.equal(Number(tag), 1, `tag bastidores em ${slug}`);
    }
    assert.ok(migrado.prepare("SELECT id FROM tags WHERE slug = 'bastidores'").get());
    const marcador = migrado
      .prepare('SELECT valor FROM configuracoes WHERE chave = ?')
      .get(MIGRACAO_CATEGORIAS_AB008);
    assert.equal(marcador.valor, '1');

    // Artigos de segurança do banco antigo não são movidos automaticamente
    const canal = migrado
      .prepare("SELECT c.slug FROM artigos a JOIN categorias c ON c.id = a.categoria_id WHERE a.slug = 'canal-seguro-por-padrao-sem-moderacao-por-dentro'")
      .get();
    assert.equal(canal.slug, 'plataforma');

    // Idempotência: rodar de novo não recria nem altera nada
    const segunda = aplicarMigracoesDeDados(migrado, { agora: AGORA });
    assert.equal(segunda.aplicada, false);

    // Gestão livre continua valendo: recriar Bastidores no painel não é desfeito no próximo boot
    const recriada = criarCategoria(migrado, {
      nome: 'Bastidores',
      descricao: 'Categoria criada de novo pelo dono.',
      icone: '✦',
    }, { agora: AGORA });
    assert.equal(recriada.erros.nome, undefined);
    assert.equal(recriada.categoria.slug, 'bastidores');
    fecharBanco(migrado);

    const reaberto = abrirBanco({ arquivo, semear: true, agora: AGORA, senhaDono: 'senha-teste-123' });
    assert.ok(obterCategoriaPorSlug(reaberto, 'bastidores'), 'migração não pode desfazer categoria recriada no painel');
    assert.equal(reaberto.infoMigracaoCategorias?.aplicada, false);
    fecharBanco(reaberto);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
