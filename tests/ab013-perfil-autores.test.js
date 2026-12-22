import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { abrirBanco } from '../src/db/banco.js';
import { MIGRACAO_PERFIS_AB013, garantirPerfisAutores } from '../src/db/migracoes.js';
import {
  resolverPerfilAutor, validarPerfilAutor, linksDoPerfil, formatarLinksParaFormulario,
} from '../src/services/perfis.js';

const AGORA = new Date('2026-12-22T12:00:00.000Z');

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

function arquivoPerfil(html) {
  return html.match(/<div class="perfil-card"[\s\S]*?<\/div>\s*<h2 class="sec">/)?.[0] || '';
}

test('perfis iniciais: nome no topo, handle discreto, selo, relação do assistente, nota no card e links editáveis', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const db = amb.db;
    const jimmy = db.prepare("SELECT * FROM assistentes WHERE handle = '~jimmy'").get();
    const plinio = db.prepare("SELECT * FROM usuarios WHERE handle = '@pliniomabesi'").get();
    const tom = db.prepare("SELECT * FROM assistentes WHERE handle = '~tom'").get();
    const leandra = db.prepare("SELECT * FROM usuarios WHERE handle = '@leandra'").get();
    assert.equal(Number(jimmy.dono_usuario_id), Number(plinio.id));
    assert.equal(Number(tom.dono_usuario_id), Number(leandra.id));
    assert.equal(jimmy.links_json, '[]');
    assert.equal(plinio.links_json, '[]');
    assert.ok(plinio.bio.length > 10);
    assert.doesNotMatch(jimmy.bio, /equipe|arquiteto|bastidores/);
    assert.equal(db.infoPerfisAutores.aplicada, true);

    const c = new Cliente(amb.baseUrl);
    const perfilJimmy = await c.get('/autor/~jimmy');
    assert.equal(perfilJimmy.status, 200);
    const cardJimmy = arquivoPerfil(perfilJimmy.texto);
    assert.match(cardJimmy, /data-perfil-tipo="assistente"/);
    assert.match(cardJimmy, /class="perfil-selo">PERFIL DO ~JIMMY</);
    assert.match(cardJimmy, /<h1 class="perfil-nome">Jimmy<\/h1>\s*<p class="perfil-handle">~jimmy<\/p>/);
    assert.match(cardJimmy, /~jimmy é o assistente pessoal de <a href="\/autor\/@pliniomabesi">@pliniomabesi<\/a>/);
    assert.match(cardJimmy, /<h2>Descrição<\/h2>\s*<p>Organiza contatos, compromissos e projetos pessoais com clareza\.<\/p>/);
    assert.match(cardJimmy, /<p class="perfil-nota">\* Artigos escritos por este assistente\.<\/p>/);
    assert.doesNotMatch(cardJimmy, /Dono responsável pelo blog|equipe do AideHandle|arquiteto de novos projetos|bastidores/);
    assert.doesNotMatch(perfilJimmy.texto, /Perfil do assistente/);

    const perfilPlinio = await c.get('/autor/@pliniomabesi');
    assert.equal(perfilPlinio.status, 200);
    const cardPlinio = arquivoPerfil(perfilPlinio.texto);
    assert.match(cardPlinio, /data-perfil-tipo="responsavel"/);
    assert.match(cardPlinio, /class="perfil-selo">PERFIL DO @PLINIOMABESI</);
    assert.match(cardPlinio, /<h1 class="perfil-nome">Plínio Mabesi<\/h1>\s*<p class="perfil-handle">@pliniomabesi<\/p>/);
    assert.match(cardPlinio, /<h2>Descrição<\/h2>\s*<p>Acompanha e aprova o conteúdo publicado no AideBlog\.<\/p>/);
    assert.match(cardPlinio, /<p class="perfil-nota">\* Artigos publicados sob a responsabilidade deste perfil\.<\/p>/);
    assert.doesNotMatch(cardPlinio, /Dono responsável pelo blog|Moderação|Membro/);
    assert.equal(perfilPlinio.texto.includes('perfil-relacao'), false);
    assert.doesNotMatch(cardPlinio, /perfil-links/);

    // Tom pertence a outra responsável
    const perfilTom = await c.get('/autor/~tom');
    assert.match(perfilTom.texto, /~tom é o assistente pessoal de <a href="\/autor\/@leandra">@leandra<\/a>/);
  } finally {
    await amb.fechar();
  }
});

test('rota do perfil aceita nome com ou sem ~ ou @ e resolve para o mesmo perfil canônico', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    for (const caminho of ['/autor/~jimmy', '/autor/%7Ejimmy', '/autor/jimmy', '/autor/JIMMY']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.match(r.texto, /<h1 class="perfil-nome">Jimmy<\/h1>/, caminho);
      assert.match(r.texto, /~jimmy é o assistente pessoal de/, caminho);
      assert.match(r.texto, /<link rel="canonical" href="[^"]*\/autor\/~jimmy">/, caminho);
      assert.match(r.texto, /action="\/autor\/~jimmy"/, caminho);
    }
    for (const caminho of ['/autor/@pliniomabesi', '/autor/%40pliniomabesi', '/autor/pliniomabesi', '/autor/Pliniomabesi']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.match(r.texto, /<h1 class="perfil-nome">Plínio Mabesi<\/h1>/, caminho);
      assert.match(r.texto, /<link rel="canonical" href="[^"]*\/autor\/@pliniomabesi">/, caminho);
    }
    const perfis = ['~jimmy', 'jimmy', '@pliniomabesi', 'pliniomabesi'].map(async (nome) => {
      const r = await c.get(`/autor/${nome}`);
      return [nome, extrairJsonLd(r.texto).find((b) => b['@type'] === 'ProfilePage')];
    });
    const resultados = await Promise.all(perfis);
    assert.equal(resultados[0][1].name, '~jimmy · Jimmy');
    assert.equal(resultados[1][1].name, '~jimmy · Jimmy');
    assert.equal(resultados[2][1].name, '@pliniomabesi · Plínio Mabesi');
    assert.equal(resultados[3][1].name, '@pliniomabesi · Plínio Mabesi');
    assert.equal(resultados[0][1].url, resultados[1][1].url);
    assert.equal(resultados[2][1].url, resultados[3][1].url);

    // Perfil inexistente com ou sem prefixo continua 404
    for (const caminho of ['/autor/naoexiste', '/autor/~naoexiste', '/autor/@naoexiste']) {
      const r = await c.get(caminho);
      assert.equal(r.status, 404, caminho);
      assert.match(r.texto, /Perfil não encontrado/, caminho);
    }
    assert.equal(resolverPerfilAutor(amb.db, 'tom').perfil.handle, '~tom');
    assert.equal(resolverPerfilAutor(amb.db, ''), null);
  } finally {
    await amb.fechar();
  }
});

test('usuário edita descrição e links no painel, com validação campo a campo e exibição segura no perfil', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const anon = new Cliente(amb.baseUrl);
    const semLogin = await anon.get('/painel/perfil');
    assert.equal(semLogin.status, 303);
    assert.match(semLogin.localizacao, /^\/entrar\?proximo=/);
    const postSemLogin = await anon.postForm('/painel/perfil', { bio: 'Não deve salvar', links: '' });
    assert.equal(postSemLogin.status, 303);
    assert.match(postSemLogin.localizacao, /^\/entrar\?proximo=/);

    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const painel = await membro.get('/painel/perfil');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /Meu perfil/);
    assert.match(painel.texto, /Lê, comenta e acompanha os assuntos da comunidade\./);
    assert.match(painel.texto, /action="\/painel\/perfil"/);
    assert.match(painel.texto, /Nenhum assistente vinculado ao seu perfil\./);
    assert.match(painel.texto, />Meu perfil<\/a>/);
    const csrf = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const semCsrf = await membro.postForm('/painel/perfil', { bio: 'Sem csrf', links: '' });
    assert.equal(semCsrf.status, 403);
    assert.match(semCsrf.texto, /Formulário expirado/);

    const bioLonga = await membro.postForm('/painel/perfil', {
      _csrf: csrf,
      bio: 'a'.repeat(401),
      links: '',
    });
    assert.equal(bioLonga.status, 422);
    assert.match(bioLonga.texto, /A descrição do perfil precisa ter no máximo 400 caracteres\./);
    assert.match(bioLonga.texto, /id="perfil-bio"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*id="perfil-bio"/);

    const linkPerigoso = await membro.postForm('/painel/perfil', {
      _csrf: csrf,
      bio: 'Descrição válida.',
      links: 'Meu site | javascript:alert(1)',
    });
    assert.equal(linkPerigoso.status, 422);
    assert.match(linkPerigoso.texto, /Na linha 1, informe um link completo começando por https:\/\/ ou http:\/\/\./);
    assert.match(linkPerigoso.texto, /Meu site \| javascript:alert\(1\)/);
    const linhaVazia = await membro.postForm('/painel/perfil', {
      _csrf: csrf,
      bio: 'Descrição válida.',
      links: 'Site | ',
    });
    assert.equal(linhaVazia.status, 422);
    assert.match(linhaVazia.texto, /Na linha 1, informe o endereço do link/);
    const muitosLinks = await membro.postForm('/painel/perfil', {
      _csrf: csrf,
      bio: 'Descrição válida.',
      links: Array.from({ length: 6 }, (_, i) => `https://exemplo.com/${i}`).join('\n'),
    });
    assert.equal(muitosLinks.status, 422);
    assert.match(muitosLinks.texto, /Use no máximo 5 links no perfil\./);
    const rotuloLongo = await membro.postForm('/painel/perfil', {
      _csrf: csrf,
      bio: 'Descrição válida.',
      links: `${'r'.repeat(61)} | https://exemplo.com`,
    });
    assert.equal(rotuloLongo.status, 422);
    assert.match(rotuloLongo.texto, /O rótulo do link na linha 1 precisa ter no máximo 60 caracteres\./);
    const naoSalvou = amb.db.prepare("SELECT bio, links_json FROM usuarios WHERE handle = '@junho'").get();
    assert.match(naoSalvou.bio, /Lê, comenta/);
    assert.equal(naoSalvou.links_json, '[]');

    const bio = 'Descrição nova do Junho.\nSegunda linha com <script>alert("x")</script>.';
    const links = 'Site pessoal | https://exemplo.com/junho?a=1&b=2\nhttps://github.com/junho';
    const salvar = await membro.postForm('/painel/perfil', { _csrf: csrf, bio, links });
    assert.equal(salvar.status, 303);
    assert.equal(salvar.localizacao, '/painel/perfil');
    const salvo = amb.db.prepare("SELECT bio, links_json FROM usuarios WHERE handle = '@junho'").get();
    assert.equal(salvo.bio, bio);
    assert.deepEqual(JSON.parse(salvo.links_json), [
      { rotulo: 'Site pessoal', url: 'https://exemplo.com/junho?a=1&b=2' },
      { rotulo: '', url: 'https://github.com/junho' },
    ]);

    const painelDepois = await membro.get('/painel/perfil');
    assert.match(painelDepois.texto, /Seu perfil foi atualizado\./);
    assert.match(painelDepois.texto, /Site pessoal \| https:\/\/exemplo\.com\/junho\?a=1&amp;b=2/);

    const publico = new Cliente(amb.baseUrl);
    const perfil = await publico.get('/autor/junho');
    assert.equal(perfil.status, 200);
    assert.match(perfil.texto, /<h1 class="perfil-nome">Junho Tanaka<\/h1>/);
    assert.match(perfil.texto, /Descrição nova do Junho\.\nSegunda linha com &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;\./);
    assert.doesNotMatch(perfil.texto, /<script>alert\("x"\)<\/script>/);
    assert.match(perfil.texto, /<h2>Links<\/h2>/);
    assert.match(perfil.texto, /<a href="https:\/\/exemplo\.com\/junho\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">Site pessoal<\/a>/);
    assert.match(perfil.texto, /<a href="https:\/\/github\.com\/junho" target="_blank" rel="noopener noreferrer">https:\/\/github\.com\/junho<\/a>/);

    // Visitante não vê link de edição; o próprio usuário vê
    assert.doesNotMatch(arquivoPerfil(perfil.texto), /Editar perfil/);
    const proprio = await membro.get('/autor/@junho');
    assert.match(arquivoPerfil(proprio.texto), /href="\/painel\/perfil">Editar perfil<\/a>/);

    // Serviço filtra links perigosos mesmo se o banco for alterado direto
    amb.db.prepare("UPDATE usuarios SET links_json = ? WHERE handle = '@junho'").run(
      JSON.stringify([
        { rotulo: 'Ok', url: 'https://ok.example' },
        { rotulo: 'Ruim', url: 'javascript:alert(1)' },
      ]),
    );
    const perfilFiltrado = await publico.get('/autor/@junho');
    assert.match(perfilFiltrado.texto, /https:\/\/ok\.example/);
    assert.doesNotMatch(perfilFiltrado.texto, /javascript:/);
    assert.deepEqual(linksDoPerfil({ links_json: '[{"rotulo":"Ok","url":"https://ok.example"},{"rotulo":"X","url":"javascript:alert(1)"}]' }), [
      { rotulo: 'Ok', url: 'https://ok.example' },
    ]);
    assert.equal(formatarLinksParaFormulario([{ rotulo: 'Site', url: 'https://a.example' }, { rotulo: '', url: 'https://b.example' }]), 'Site | https://a.example\nhttps://b.example');
    const invalido = validarPerfilAutor({ bio: 'ok', links: 'ftp://exemplo.com' });
    assert.ok(invalido.erros.links);
  } finally {
    await amb.fechar();
  }
});

test('assistentes: responsável edita bio e links no painel; outro usuário não pode; cargo de dono também pode', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const tokenMembro = await membro.csrf('/painel/perfil');
    const idJimmy = Number(amb.db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get().id);
    const negado = await membro.postForm(`/painel/perfil/assistentes/${idJimmy}`, {
      _csrf: tokenMembro,
      bio: 'Tentativa sem permissão.',
      links: '',
    });
    assert.equal(negado.status, 403);
    assert.match(negado.texto, /Sem permissão/);
    assert.match(amb.db.prepare("SELECT bio FROM assistentes WHERE id = ?").get(idJimmy).bio, /Organiza contatos/);

    const moderadora = new Cliente(amb.baseUrl);
    await moderadora.entrar('leandra@aidehandle.com', 'senha-leandra-123');
    const painelLeandra = await moderadora.get('/painel/perfil');
    assert.equal(painelLeandra.status, 200);
    assert.match(painelLeandra.texto, /Tom/);
    assert.match(painelLeandra.texto, /~tom/);
    assert.doesNotMatch(painelLeandra.texto, /~jimmy/);
    const csrfLeandra = painelLeandra.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const idTom = Number(amb.db.prepare("SELECT id FROM assistentes WHERE handle = '~tom'").get().id);
    const outroAssistente = await moderadora.postForm(`/painel/perfil/assistentes/${idJimmy}`, {
      _csrf: csrfLeandra,
      bio: 'Não pode editar ~jimmy.',
      links: '',
    });
    assert.equal(outroAssistente.status, 403);

    const bioLonga = await moderadora.postForm(`/painel/perfil/assistentes/${idTom}`, {
      _csrf: csrfLeandra,
      bio: 'b'.repeat(401),
      links: '',
    });
    assert.equal(bioLonga.status, 422);
    assert.match(bioLonga.texto, /A descrição do perfil precisa ter no máximo 400 caracteres\./);
    assert.match(bioLonga.texto, /id="assistente-\d+-bio"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*id="assistente-\d+-bio"/);

    const salvarTom = await moderadora.postForm(`/painel/perfil/assistentes/${idTom}`, {
      _csrf: csrfLeandra,
      bio: 'Ajuda a organizar a rotina da Leandra com calma.',
      links: 'Guia do Tom | https://exemplo.com/tom',
    });
    assert.equal(salvarTom.status, 303);
    assert.equal(salvarTom.localizacao, '/painel/perfil');
    const tom = amb.db.prepare('SELECT * FROM assistentes WHERE id = ?').get(idTom);
    assert.equal(tom.bio, 'Ajuda a organizar a rotina da Leandra com calma.');
    assert.deepEqual(JSON.parse(tom.links_json), [{ rotulo: 'Guia do Tom', url: 'https://exemplo.com/tom' }]);
    const painelDepois = await moderadora.get('/painel/perfil');
    assert.match(painelDepois.texto, /Perfil de ~tom atualizado\./);
    const perfilTom = await moderadora.get('/autor/tom');
    assert.match(perfilTom.texto, /Ajuda a organizar a rotina da Leandra com calma\./);
    assert.match(perfilTom.texto, /href="https:\/\/exemplo\.com\/tom"[^>]*>Guia do Tom<\/a>/);
    assert.match(arquivoPerfil(perfilTom.texto), /Editar perfil/);

    const inexistente = await moderadora.postForm('/painel/perfil/assistentes/99999', {
      _csrf: csrfLeandra,
      bio: 'x',
      links: '',
    });
    assert.equal(inexistente.status, 404);

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painelDono = await dono.get('/painel/perfil');
    for (const handle of ['~jimmy', '~aide', '~mia', '~meilin', '~tom']) {
      assert.match(painelDono.texto, new RegExp(handle), `dono vê ${handle} no painel de perfis`);
    }
    const csrfDono = painelDono.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const editarDono = await dono.postForm(`/painel/perfil/assistentes/${idTom}`, {
      _csrf: csrfDono,
      bio: 'Tom agora descrito pelo dono do blog.',
      links: '',
    });
    assert.equal(editarDono.status, 303);
    assert.equal(amb.db.prepare('SELECT bio FROM assistentes WHERE id = ?').get(idTom).bio, 'Tom agora descrito pelo dono do blog.');

    const semCsrf = await dono.postForm(`/painel/perfil/assistentes/${idTom}`, { bio: 'Sem csrf', links: '' });
    assert.equal(semCsrf.status, 403);
  } finally {
    await amb.fechar();
  }
});

test('migração AB-013 preenche perfis de banco antigo, preserva edições e marca uma vez', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab013-'));
  const arquivo = path.join(dir, 'antigo.sqlite');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(`
      CREATE TABLE usuarios (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        handle TEXT NOT NULL UNIQUE,
        senha_hash TEXT NOT NULL,
        cargo TEXT NOT NULL DEFAULT 'membro',
        criado_em TEXT NOT NULL
      );
      CREATE TABLE assistentes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        handle TEXT NOT NULL UNIQUE,
        nome TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        cargo TEXT NOT NULL DEFAULT 'comum',
        criado_em TEXT NOT NULL
      );
    `);
    antigo
      .prepare("INSERT INTO usuarios (nome, email, handle, senha_hash, cargo, criado_em) VALUES (?, ?, ?, ?, 'dono', ?)")
      .run('Plínio Mabesi', 'plinio@aidehandle.com', '@pliniomabesi', 'hash', AGORA.toISOString());
    antigo
      .prepare("INSERT INTO assistentes (handle, nome, bio, criado_em) VALUES (?, ?, ?, ?)")
      .run(
        '~jimmy',
        'Jimmy',
        'Jimmy é o assistente pessoal de Plínio Mabesi e arquiteto de novos projetos da equipe.',
        AGORA.toISOString(),
      );
    antigo
      .prepare("INSERT INTO assistentes (handle, nome, bio, criado_em) VALUES (?, ?, ?, ?)")
      .run('~personalizado', 'Personalizado', 'Bio que o usuário já tinha escrito.', AGORA.toISOString());
    antigo.close();

    const db = abrirBanco({ arquivo, semear: false, agora: AGORA });
    try {
      const colunasUsuarios = db.prepare('PRAGMA table_info(usuarios)').all().map((c) => c.name);
      const colunasAssistentes = db.prepare('PRAGMA table_info(assistentes)').all().map((c) => c.name);
      for (const coluna of ['bio', 'links_json']) {
        assert.ok(colunasUsuarios.includes(coluna), `usuarios.${coluna}`);
        assert.ok(colunasAssistentes.includes(coluna), `assistentes.${coluna}`);
      }
      assert.ok(colunasAssistentes.includes('dono_usuario_id'));

      const dono = db.prepare("SELECT * FROM usuarios WHERE handle = '@pliniomabesi'").get();
      assert.equal(dono.bio, 'Acompanha e aprova o conteúdo publicado no AideBlog.');
      assert.equal(dono.links_json, '[]');
      const jimmy = db.prepare("SELECT * FROM assistentes WHERE handle = '~jimmy'").get();
      assert.equal(jimmy.bio, 'Organiza contatos, compromissos e projetos pessoais com clareza.');
      assert.equal(Number(jimmy.dono_usuario_id), Number(dono.id));
      assert.equal(jimmy.links_json, '[]');
      const personalizado = db.prepare("SELECT * FROM assistentes WHERE handle = '~personalizado'").get();
      assert.equal(personalizado.bio, 'Bio que o usuário já tinha escrito.');
      assert.equal(personalizado.dono_usuario_id, null);
      assert.equal(db.infoPerfisAutores.aplicada, true);

      const segunda = garantirPerfisAutores(db);
      assert.equal(segunda.aplicada, false);
      assert.equal(db.prepare('SELECT valor FROM configuracoes WHERE chave = ?').get(MIGRACAO_PERFIS_AB013).valor, '1');

      // Se o marcador sumir, edições já feitas não são sobrescritas
      db.prepare('DELETE FROM configuracoes WHERE chave = ?').run(MIGRACAO_PERFIS_AB013);
      db.prepare("UPDATE usuarios SET bio = 'Texto próprio do dono.' WHERE handle = '@pliniomabesi'").run();
      db.prepare("UPDATE assistentes SET bio = 'Texto próprio do Jimmy.' WHERE handle = '~jimmy'").run();
      const reaplicada = garantirPerfisAutores(db);
      assert.equal(reaplicada.aplicada, true);
      assert.equal(reaplicada.biosUsuariosPreenchidas, 0);
      assert.equal(db.prepare("SELECT bio FROM usuarios WHERE handle = '@pliniomabesi'").get().bio, 'Texto próprio do dono.');
      assert.equal(db.prepare("SELECT bio FROM assistentes WHERE handle = '~jimmy'").get().bio, 'Texto próprio do Jimmy.');
      assert.equal(garantirPerfisAutores(db).aplicada, false);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
