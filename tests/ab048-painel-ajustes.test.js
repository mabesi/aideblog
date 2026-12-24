import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { abrirBanco } from '../src/db/banco.js';
import { listarFaqAdmin } from '../src/services/faq.js';
import { listarSinonimosChat } from '../src/services/sinonimos.js';
import { registrarPerguntaSemRespostaChat } from '../src/services/perguntasSemResposta.js';

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

test('AB-048: terminologia @user para pessoa e ~handle só para assistente em painel, páginas, FAQ e chat', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const usuarios = await dono.get('/painel/usuarios');
    assert.match(usuarios.texto, /<th>@user<\/th>/);
    assert.doesNotMatch(usuarios.texto, /@handle/);
    const detalhe = await dono.get('/painel/usuarios/1');
    assert.match(detalhe.texto, /<label for="det-usuario-handle">@user<\/label>/);
    assert.doesNotMatch(detalhe.texto, /@handle/);
    const perfil = await dono.get('/painel/perfil');
    assert.match(perfil.texto, /abaixo do seu @user no perfil público/);
    assert.doesNotMatch(perfil.texto, /@handle/);
    const novoUsuario = await dono.postForm('/painel/usuarios', {
      _csrf: await dono.csrf('/painel/usuarios'),
      nome: 'Teste',
      email: 'teste@exemplo.com',
      handle: '',
      senha: 'senha-forte-123',
      cargo: 'visitante',
    });
    assert.equal(novoUsuario.status, 422);
    assert.match(novoUsuario.texto, /Informe o @user do perfil\./);
    assert.doesNotMatch(novoUsuario.texto, /@handle/);

    const faq = await dono.get('/faq');
    assert.doesNotMatch(faq.texto, /@handle/);
    assert.match(faq.texto, /Como atualizar meu perfil, nome ou @user\?/);
    assert.match(faq.texto, /~handle/);
    const errorPerfil = await new Cliente(amb.baseUrl).get('/autor/naoexiste');
    assert.equal(errorPerfil.status, 404);
    assert.match(errorPerfil.texto, /@user do responsável/);
    assert.doesNotMatch(errorPerfil.texto, /@handle/);

    const pergunta = listarFaqAdmin(amb.db).flatMap((g) => g.perguntas).find((p) => /Como atualizar meu perfil/.test(p.pergunta));
    assert.ok(pergunta);
    assert.match(pergunta.pergunta, /@user\?/);
    const sinonimos = listarSinonimosChat(amb.db);
    assert.ok(sinonimos.every((s) => !s.sinonimo.includes('@handle') && !s.termo.includes('@handle')));
  } finally {
    await amb.fechar();
  }
});

test('AB-048: bancos antigos trocam @handle por @user no FAQ e nas palavras semelhantes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab048-'));
  const arquivo = path.join(dir, 'antigo.sqlite');
  try {
    const db = abrirBanco({ arquivo, semear: true, agora: new Date('2026-12-22T12:00:00Z'), senhaDono: 'senha-teste-123' });
    db.prepare("UPDATE faq_perguntas SET pergunta = 'Como atualizar meu perfil, nome ou @handle?' WHERE pergunta LIKE 'Como atualizar meu perfil%'").run();
    db.prepare("UPDATE faq_perguntas SET resposta = replace(resposta, '@user', '@handle') WHERE pergunta = 'Como atualizar meu perfil, nome ou @handle?'").run();
    db.prepare("DELETE FROM chat_sinonimos WHERE sinonimo = 'perfilhandle'").run();
    db.prepare("INSERT INTO chat_sinonimos (sinonimo, termo, criado_em, atualizado_em) VALUES ('perfilhandle', '@handle', '2026-12-22T12:00:00.000Z', '2026-12-22T12:00:00.000Z')").run();
    db.close();

    const reaberto = abrirBanco({ arquivo, semear: false, agora: new Date('2026-12-22T12:00:00Z') });
    try {
      const linha = reaberto.prepare("SELECT pergunta, resposta FROM faq_perguntas WHERE pergunta LIKE 'Como atualizar meu perfil%'").get();
      assert.equal(linha.pergunta, 'Como atualizar meu perfil, nome ou @user?');
      assert.doesNotMatch(linha.resposta, /@handle/);
      assert.match(linha.resposta, /@user/);
      const sinonimo = reaberto.prepare("SELECT * FROM chat_sinonimos WHERE sinonimo = 'perfilhandle'").get();
      assert.ok(sinonimo);
      assert.equal(sinonimo.termo, '@user');
    } finally {
      reaberto.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AB-048: Facebook, LinkedIn e TikTok entram nas redes do perfil, no painel e na exibição pública', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/redes');
    for (const rede of ['facebook', 'linkedin', 'tiktok']) {
      assert.match(painel.texto, new RegExp(`id="rede-${rede}" type="url" name="${rede}"`));
    }
    const csrf = await dono.csrf('/painel/redes');
    const salvo = await dono.postForm('/painel/redes', {
      _csrf: csrf,
      instagram: 'https://instagram.com/aideblog',
      youtube: '',
      x: '',
      discord: '',
      facebook: 'https://facebook.com/aideblog',
      linkedin: 'https://linkedin.com/company/aideblog',
      tiktok: 'https://tiktok.com/@aideblog',
    });
    assert.equal(salvo.status, 303);

    for (const caminho of ['/', '/contato']) {
      const pagina = await dono.get(caminho);
      assert.equal(pagina.status, 200, caminho);
      assert.match(pagina.texto, /href="https:\/\/facebook\.com\/aideblog"[^>]*aria-label="Facebook"/);
      assert.match(pagina.texto, /href="https:\/\/linkedin\.com\/company\/aideblog"[^>]*aria-label="LinkedIn"/);
      assert.match(pagina.texto, /href="https:\/\/tiktok\.com\/@aideblog"[^>]*aria-label="TikTok"/);
      assert.match(pagina.texto, /class="rede-svg rede-facebook"/);
      assert.match(pagina.texto, /class="rede-svg rede-linkedin"/);
      assert.match(pagina.texto, /class="rede-svg rede-tiktok"/);
      assert.doesNotMatch(pagina.texto, /aria-label="YouTube"/);
    }
    const home = await dono.get('/');
    const site = extrairJsonLd(home.texto).flatMap((b) => b['@graph'] || []).find((n) => n['@type'] === 'Organization');
    assert.ok(site.sameAs.includes('https://facebook.com/aideblog'));
    assert.ok(site.sameAs.includes('https://linkedin.com/company/aideblog'));
    assert.ok(site.sameAs.includes('https://tiktok.com/@aideblog'));
  } finally {
    await amb.fechar();
  }
});

test('AB-048: FAQ do painel filtra por categoria mantendo busca e paginação', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const lojas = amb.db.prepare("SELECT id FROM categorias WHERE slug = 'lojas'").get();
    const lista = await dono.get('/painel/faq');
    assert.match(lista.texto, /<select id="faq-filtro-categoria" name="categoria_id"/);
    assert.match(lista.texto, /<option value="">Todas as categorias<\/option>/);

    const filtrada = await dono.get(`/painel/faq?categoria_id=${lojas.id}`);
    assert.equal(filtrada.status, 200);
    assert.match(filtrada.texto, /Dá para vender coisas pelo AideHandle\?/);
    assert.match(filtrada.texto, /Como meu assistente conversa com uma loja pelo AideHandle\?/);
    assert.doesNotMatch(filtrada.texto, /O que é IA\?/);
    assert.match(filtrada.texto, /<option value="\d+" selected>Lojas<\/option>/);
    const total = Number(filtrada.texto.match(/Mostrando 1–\d+ de (\d+) itens/)[1]);
    assert.ok(total > 0 && total < 108);

    const porSlug = await dono.get('/painel/faq?categoria=lojas');
    assert.equal(porSlug.status, 200);
    assert.match(porSlug.texto, /<option value="\d+" selected>Lojas<\/option>/);
    assert.match(porSlug.texto, /Dá para vender coisas pelo AideHandle\?/);
    assert.doesNotMatch(porSlug.texto, /O que é IA\?/);
  } finally {
    await amb.fechar();
  }
});

test('AB-048: palavras semelhantes têm listagem CMS paginada e edição em página de detalhe', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina1 = await dono.get('/painel/faq/sinonimos');
    assert.equal(pagina1.status, 200);
    assert.match(pagina1.texto, /Mostrando 1–10 de 16 itens/);
    assert.match(pagina1.texto, /href="\/painel\/faq\/sinonimos\?pagina=2"/);
    assert.match(pagina1.texto, /href="\/painel\/faq\/sinonimos\/\d+">Editar/);
    assert.doesNotMatch(pagina1.texto, /“sala” → “salas”/);
    const pagina2 = await dono.get('/painel/faq/sinonimos?pagina=2');
    assert.match(pagina2.texto, /Mostrando 11–16 de 16 itens/);
    assert.match(pagina2.texto, /“sala” → “salas”/);

    const item = listarSinonimosChat(amb.db).find((s) => s.sinonimo === 'robo');
    const detalhe = await dono.get(`/painel/faq/sinonimos/${item.id}`);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, /Palavra semelhante #/);
    assert.match(detalhe.texto, new RegExp(`id="faq-sinonimo-${item.id}" type="text" name="sinonimo"`));
    const csrf = detalhe.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const salvo = await dono.postForm(`/painel/faq/sinonimos/${item.id}`, {
      _csrf: csrf,
      sinonimo: 'robô',
      termo: 'assistente',
    });
    assert.equal(salvo.status, 303);
    assert.equal(salvo.localizacao, '/painel/faq/sinonimos');
    assert.equal(listarSinonimosChat(amb.db).find((s) => s.id === item.id).sinonimo, 'robo');

    const novoInvalido = await dono.postForm('/painel/faq/sinonimos', {
      _csrf: csrf,
      sinonimo: 'palavra muito longa',
      termo: 'assistente',
    });
    assert.equal(novoInvalido.status, 422);
    assert.match(novoInvalido.texto, /O sinônimo deve ser uma palavra só/);
    assert.match(novoInvalido.texto, /id="novo-sinonimo" type="text" name="sinonimo"/);
  } finally {
    await amb.fechar();
  }
});

test('AB-048: perguntas sem resposta têm listagem paginada com revisar e excluir', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const palavras = ['alfa', 'bravo', 'carlos', 'delta', 'eco', 'foca', 'golf', 'hotel', 'india', 'julieta', 'kilo', 'lima'];
    palavras.forEach((palavra, indice) => {
      registrarPerguntaSemRespostaChat(amb.db, {
        pergunta: `Como resolver ${palavra}?`,
        agora: new Date(amb.agora().getTime() - (12 - indice) * 60000),
        origem: 'blog',
      });
    });
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const pagina1 = await dono.get('/painel/faq/sem-resposta');
    assert.equal(pagina1.status, 200);
    assert.match(pagina1.texto, /Mostrando 1–10 de 12 itens/);
    assert.match(pagina1.texto, /href="\/painel\/faq\/sem-resposta\?pagina=2"/);
    assert.match(pagina1.texto, /sem identificar o visitante/);
    assert.match(pagina1.texto, /1 vez \(tema parecido\)/);
    assert.match(pagina1.texto, /form[^>]*action="\/painel\/faq\/sem-resposta\/revisar"/);
    const pagina2 = await dono.get('/painel/faq/sem-resposta?pagina=2');
    assert.match(pagina2.texto, /Mostrando 11–12 de 12 itens/);

    const csrf = pagina1.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const revisar = await dono.postForm('/painel/faq/sem-resposta/revisar', {
      _csrf: csrf,
      ids: String(amb.db.prepare("SELECT id FROM chat_perguntas_sem_resposta WHERE pergunta = 'Como resolver alfa?'").get().id),
    });
    assert.equal(revisar.status, 303);
    assert.equal(revisar.localizacao, '/painel/faq/sem-resposta');
    const depois = await dono.get('/painel/faq/sem-resposta');
    assert.match(depois.texto, /Mostrando 1–10 de 11 itens/);

    const painelFaq = await dono.get('/painel/faq');
    assert.match(painelFaq.texto, /href="\/painel\/faq\/sinonimos"/);
    assert.match(painelFaq.texto, /href="\/painel\/faq\/sem-resposta"/);
  } finally {
    await amb.fechar();
  }
});
