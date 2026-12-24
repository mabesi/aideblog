import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { carregarConfig } from '../src/config.js';
import { criarUsuario, validarUsuario, autenticarUsuarioAsync } from '../src/services/usuarios.js';
import { gerarHashSenhaAsync, verificarSenhaAsync, LIMITE_SENHA } from '../src/lib/senha.js';
import { criarChaveApi } from '../src/services/chaves.js';

async function iniciarModeloFalso(resposta = 'Resposta de teste do assistente.') {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      let json = {};
      try { json = JSON.parse(corpo); } catch { json = {}; }
      estado.chamadas.push(json);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }],
      }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/v1`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

function envModelo(modelo, extras = {}) {
  return {
    MODEL_PROVIDER: 'openai',
    MODEL_NAME: 'modelo-teste',
    MODEL_API_KEY: 'segredo_ab041_nao_vazar',
    MODEL_BASE_URL: modelo.url,
    MODEL_TIMEOUT_MS: '5000',
    ...extras,
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('AB-041/0001: login limita tentativas, libera após a espera e rejeita senha acima do limite', async () => {
  const amb = await criarAmbienteTeste({
    env: {
      LOGIN_MAX_TENTATIVAS: '3',
      LOGIN_JANELA_MINUTOS: '10',
      LOGIN_BLOQUEIO_SEGUNDOS: '60',
      LOGIN_ATRASO_BASE_MS: '0',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    for (let i = 0; i < 3; i += 1) {
      const ruim = await c.entrar('plinio@aidehandle.com', `senha-errada-${i}`);
      assert.equal(ruim.status, 422);
      assert.match(ruim.texto, /E-mail ou senha incorretos\./);
    }
    const bloqueado = await c.entrar('plinio@aidehandle.com', 'senha-teste-123');
    assert.equal(bloqueado.status, 429);
    assert.match(bloqueado.texto, /Muitas tentativas de login\. Tente novamente em/);
    const retry = Number(bloqueado.headers.get('retry-after'));
    assert.ok(retry >= 59 && retry <= 60, `Retry-After inesperado: ${retry}`);
    assert.equal(retry, 60);
    const cookieSessao = bloqueado.headers.get('set-cookie') || '';
    assert.doesNotMatch(cookieSessao, /aideblog_sessao=/);

    amb.avancar(61000);
    const liberado = await c.entrar('plinio@aidehandle.com', 'senha-teste-123');
    assert.equal(liberado.status, 303);
    assert.equal(liberado.localizacao, '/painel');

    const longo = 'a'.repeat(LIMITE_SENHA + 1);
    const c2 = new Cliente(amb.baseUrl);
    const token = await c2.csrf('/entrar');
    const semMax = await c2.postForm('/entrar', {
      _csrf: token,
      email: 'plinio@aidehandle.com',
      senha: longo,
    });
    assert.equal(semMax.status, 422);
    assert.match(semMax.texto, /A senha precisa ter no máximo 128 caracteres\./);

    const validacao = validarUsuario(amb.db, {
      nome: 'Ana', email: 'ana@exemplo.com', handle: '@ana', senha: longo, cargo: 'visitante',
    });
    assert.match(validacao.erros.senha, /no máximo 128 caracteres/);
    const criacao = criarUsuario(amb.db, {
      nome: 'Ana', email: 'ana@exemplo.com', handle: '@ana', senha: longo, cargo: 'visitante',
    });
    assert.match(criacao.erros.senha, /no máximo 128 caracteres/);

    const hash = await gerarHashSenhaAsync('senha-assincrona-123');
    assert.equal(await verificarSenhaAsync('senha-assincrona-123', hash), true);
    assert.equal(await verificarSenhaAsync('senha-assincrona-errada', hash), false);
    assert.equal(await autenticarUsuarioAsync(amb.db, 'naoexiste@exemplo.com', 'qualquer-senha'), null);
    assert.equal(await autenticarUsuarioAsync(amb.db, 'plinio@aidehandle.com', 'senha-errada'), null);
  } finally {
    await amb.fechar();
  }
});

test('AB-041/0003: limite do chat sobrevive à rotação de cookie, mantém resposta direta e limita logs antigos', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({
    env: envModelo(modelo, {
      CHAT_LIMITE_POR_VISITANTE: '2',
      CHAT_JANELA_MINUTOS: '10',
      CHAT_RETENCAO_LOGS_DIAS: '1',
      TRUST_PROXY: '1',
    }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    const primeira = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
    });
    assert.equal(primeira.status, 200);
    assert.equal(primeira.json.fonte, 'model');
    assert.equal(modelo.estado.chamadas.length, 1);

    const direta = await c.postJson('/chat', { _csrf: token, mensagem: 'O que é o AideHandle?' });
    assert.equal(direta.status, 200);
    assert.equal(direta.json.fonte, 'direct');
    assert.equal(modelo.estado.chamadas.length, 1);

    // Novo cookie CSRF não zera o limite no mesmo IP.
    c.cookies.delete('aideblog_csrf');
    const tokenNovo = await c.csrf('/faq');
    const bloqueada = await c.postJson('/chat', {
      _csrf: tokenNovo,
      mensagem: 'Outra pergunta nova sobre robótica lunar',
    });
    assert.equal(bloqueada.status, 429);
    assert.equal(bloqueada.json.erro.codigo, 'limite_chat');
    assert.equal(modelo.estado.chamadas.length, 1);

    const mesmoIpOutroCookie = new Cliente(amb.baseUrl);
    const tokenOutroCookie = await tokenChat(mesmoIpOutroCookie);
    const bloqueadaOutro = await mesmoIpOutroCookie.postJson('/chat', {
      _csrf: tokenOutroCookie,
      mensagem: 'Outra pergunta nova sobre robótica marciana',
    });
    assert.equal(bloqueadaOutro.status, 429);
    assert.equal(bloqueadaOutro.json.erro.codigo, 'limite_chat');

    // Resposta direta da base continua funcionando quando o limite de modelo foi atingido.
    const diretaNoLimite = await c.postJson('/chat', { _csrf: tokenNovo, mensagem: 'O que é o AideHandle?' });
    assert.equal(diretaNoLimite.status, 200);
    assert.equal(diretaNoLimite.json.fonte, 'direct');
    assert.equal(diretaNoLimite.json.sem_base, false);
    assert.match(diretaNoLimite.json.resposta, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    assert.doesNotMatch(diretaNoLimite.json.resposta, /base|FAQ|modelo|provedor|limite|ragmotor/i);
    assert.equal(modelo.estado.chamadas.length, 1);

    // Logs antigos são limpos ao passar do prazo de retenção, mantendo os recentes.
    const antes = Number(amb.db.prepare('SELECT COUNT(*) AS n FROM chat_logs').get().n);
    assert.ok(antes >= 5);
    amb.avancar(2 * 86400000);
    const depois = await c.postJson('/chat', { _csrf: tokenNovo, mensagem: 'O que é o AideHandle?' });
    assert.equal(depois.status, 200);
    assert.equal(depois.json.fonte, 'direct');
    const limiteRetencao = new Date(amb.agora().getTime() - 86400000).toISOString();
    const antigos = Number(
      amb.db.prepare('SELECT COUNT(*) AS n FROM chat_logs WHERE criado_em < ?').get(limiteRetencao).n,
    );
    assert.equal(antigos, 0);
    const restantes = amb.db.prepare('SELECT * FROM chat_logs').all();
    assert.ok(restantes.length >= 1);
    assert.ok(restantes.every((linha) => linha.criado_em >= limiteRetencao));
    assert.ok(restantes.every((linha) => /^[a-f0-9]{64}$/.test(linha.visitante_hash)));
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-041/0003: X-Forwarded-For não é confiável sem TRUST_PROXY', async () => {
  const modelo = await iniciarModeloFalso();
  const amb = await criarAmbienteTeste({
    env: envModelo(modelo, {
      CHAT_LIMITE_POR_VISITANTE: '1',
      CHAT_JANELA_MINUTOS: '10',
    }),
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);
    const primeira = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Quero um resumo criativo sobre robótica espacial',
    });
    assert.equal(primeira.status, 200);
    const tentativaComHeaderFalso = await c.postJson('/chat', {
      _csrf: token,
      mensagem: 'Outra pergunta nova sobre robótica lunar',
    }, { 'X-Forwarded-For': '203.0.113.55' });
    assert.equal(tentativaComHeaderFalso.status, 429);
    assert.equal(tentativaComHeaderFalso.json.erro.codigo, 'limite_chat');
  } finally {
    await amb.fechar();
    await modelo.fechar();
  }
});

test('AB-041/0005: cookie Secure em produção, respostas públicas sem CSRF e headers/CSP reforçados', async () => {
  assert.equal(carregarConfig({}).cookieSeguro, false);
  assert.equal(carregarConfig({ SITE_URL: 'http://localhost:3000' }).cookieSeguro, false);
  assert.equal(carregarConfig({ SITE_URL: 'https://blog.aidehandle.com' }).cookieSeguro, true);
  assert.equal(carregarConfig({ NODE_ENV: 'production' }).cookieSeguro, true);
  assert.equal(carregarConfig({ COOKIE_SEGURO: '1' }).cookieSeguro, true);
  assert.equal(carregarConfig({ COOKIE_SEGURO: '0', SITE_URL: 'https://blog.aidehandle.com' }).cookieSeguro, false);

  const amb = await criarAmbienteTeste({ env: { COOKIE_SEGURO: '1' } });
  try {
    const publico = new Cliente(amb.baseUrl);
    for (const caminho of [
      '/faq.json',
      '/api/v1/faq',
      '/estaticos/styles.css',
      '/sitemap.xml',
      '/robots.txt',
      '/capas/categoria/plataforma.svg',
    ]) {
      const r = await publico.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.equal(r.headers.get('set-cookie'), null, `não deve definir cookie em ${caminho}`);
      assert.match(r.headers.get('content-security-policy') || '', /object-src 'none'/, caminho);
      assert.match(r.headers.get('strict-transport-security') || '', /max-age=31536000/, caminho);
    }

    const home = await publico.get('/');
    assert.equal(home.status, 200);
    const setCookieHome = home.headers.get('set-cookie') || '';
    assert.match(setCookieHome, /aideblog_csrf=/);
    assert.match(setCookieHome, /Secure/);
    assert.match(setCookieHome, /HttpOnly/);
    assert.match(setCookieHome, /SameSite=Lax/);
    const csp = home.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /img-src 'self' data: https:/);
    assert.match(home.texto, /chat-painel/);
    const artigoHtml = await publico.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.equal(artigoHtml.status, 200);
    assert.match(artigoHtml.texto, /class="share-nativo"/);
    assert.match(artigoHtml.texto, /Compartilhar no WhatsApp/);

    const login = await publico.entrar('plinio@aidehandle.com', 'senha-teste-123');
    assert.equal(login.status, 303);
    const setCookieLogin = login.headers.get('set-cookie') || '';
    assert.match(setCookieLogin, /aideblog_sessao=/);
    assert.match(setCookieLogin, /(?:^|,\s*)aideblog_sessao=[^;]+; Path=\/; SameSite=Lax; HttpOnly; Secure/);
    assert.match(setCookieLogin, /(?:^|,\s*)aideblog_flash=[^;]+; Path=\/; SameSite=Lax; HttpOnly; Secure/);

    const jsonFaq = await publico.get('/faq?formato=json');
    assert.equal(jsonFaq.status, 200);
    assert.match(jsonFaq.headers.get('vary') || '', /Accept/i);
    assert.equal(jsonFaq.headers.get('set-cookie'), null);

    const assistente = amb.db.prepare("SELECT id FROM assistentes WHERE handle = '~jimmy'").get();
    const dono = amb.db.prepare("SELECT id FROM usuarios WHERE handle = '@pliniomabesi'").get();
    const artigo = amb.db.prepare(
      "SELECT id FROM artigos WHERE assistente_id = ? AND status = 'publicado' LIMIT 1",
    ).get(assistente.id);
    const chave = criarChaveApi(amb.db, {
      nome: 'Leitura AB-041',
      assistente_id: assistente.id,
      dono_id: dono.id,
      permissoes: ['artigos:ler'],
    }, { agora: amb.agora() }).chave;
    const markdown = await new Cliente(amb.baseUrl).requisitar(`/api/v1/artigos/${artigo.id}`, {
      cabecalhos: { Authorization: `Bearer ${chave}`, Accept: 'text/markdown' },
    });
    assert.equal(markdown.status, 200);
    assert.match(markdown.headers.get('content-type') || '', /text\/markdown/);
    assert.equal(markdown.headers.get('cache-control'), 'no-store');
  } finally {
    await amb.fechar();
  }
});

test('AB-041/0008: primeiro boot não imprime a senha, grava arquivo 0600 e documenta ambiente sem valores', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aideblog-ab041-'));
  const dbPath = path.join(tmp, 'aideblog.sqlite');
  const senhaPath = path.join(tmp, 'dono-senha-inicial.txt');
  let saiuStdout = '';
  let saiuStderr = '';
  let filho = null;
  try {
    filho = spawn(process.execPath, ['src/server.js'], {
      cwd: process.cwd(),
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        PORT: '0',
        HOST: '127.0.0.1',
        DB_PATH: dbPath,
        DONO_SENHA_ARQUIVO: senhaPath,
        NODE_ENV: 'production',
        SITE_URL: 'https://blog.example.test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    filho.stdout.on('data', (parte) => { saiuStdout += parte.toString(); });
    filho.stderr.on('data', (parte) => { saiuStderr += parte.toString(); });
    await new Promise((resolve, reject) => {
      const limite = setTimeout(() => reject(new Error('timeout aguardando servidor subir')), 15000);
      const verificar = () => {
        if (saiuStdout.includes('AideBlog rodando')) {
          clearTimeout(limite);
          resolve();
        }
      };
      filho.stdout.on('data', verificar);
      filho.on('exit', (codigo) => {
        clearTimeout(limite);
        reject(new Error(`servidor encerrou cedo (${codigo}): ${saiuStderr}`));
      });
      verificar();
    });

    assert.equal(fs.existsSync(senhaPath), true);
    const senha = fs.readFileSync(senhaPath, 'utf8').trim();
    assert.ok(senha.length >= 12);
    assert.equal(fs.statSync(senhaPath).mode & 0o777, 0o600);
    assert.doesNotMatch(saiuStdout, new RegExp(senha.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.doesNotMatch(`${saiuStdout}\n${saiuStderr}`, /senha:\s*\S+/i);
    assert.match(saiuStdout, /Senha inicial gravada em /);
  } finally {
    if (filho && filho.exitCode === null) {
      filho.kill('SIGTERM');
      await new Promise((resolve) => {
        const limite = setTimeout(() => { filho.kill('SIGKILL'); resolve(); }, 4000);
        filho.once('exit', () => { clearTimeout(limite); resolve(); });
      });
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  const exemplo = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8');
  for (const nome of [
    'SITE_URL', 'COOKIE_SEGURO', 'NODE_ENV', 'DB_PATH', 'DONO_SENHA',
    'DONO_SENHA_ARQUIVO', 'TRUST_PROXY', 'LOGIN_MAX_TENTATIVAS',
    'CHAT_RETENCAO_LOGS_DIAS', 'MODEL_API_KEY',
  ]) {
    assert.match(exemplo, new RegExp(`^${nome}=$`, 'm'), `.env.example deve documentar ${nome} sem valor`);
  }
  assert.doesNotMatch(exemplo, /(?:gsk_|sk-|ab_[a-f0-9]{20,})/i);
  const deploy = fs.readFileSync(path.join(process.cwd(), 'docs/DEPLOYMENT.md'), 'utf8');
  assert.match(deploy, /TRUST_PROXY/);
  assert.match(deploy, /DONO_SENHA_ARQUIVO/);
  assert.match(deploy, /0600/);
});
