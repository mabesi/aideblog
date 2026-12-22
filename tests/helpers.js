import http from 'node:http';
import { carregarConfig } from '../src/config.js';
import { abrirBanco } from '../src/db/banco.js';
import { criarApp } from '../src/app.js';

export const AGORA_BASE = new Date('2026-12-22T12:00:00.000Z');

export async function criarAmbienteTeste({ agoraInicial = AGORA_BASE, semear = true, senhaDono = 'senha-teste-123', senhas = { '@leandra': 'senha-leandra-123', '@junho': 'senha-junho-123' }, env = {} } = {}) {
  let agoraAtual = new Date(agoraInicial);
  const db = abrirBanco({
    arquivo: ':memory:',
    semear,
    agora: agoraAtual,
    senhaDono,
    senhas,
  });
  const config = {
    ...carregarConfig(env),
    porta: 0,
    host: '127.0.0.1',
    arquivoBanco: ':memory:',
    siteUrl: '',
    cookieSeguro: false,
  };
  const app = criarApp({ db, config, agora: () => new Date(agoraAtual) });
  const servidor = http.createServer((req, res) => {
    app(req, res).catch((erro) => {
      console.error(erro);
      if (!res.headersSent) res.writeHead(500);
      res.end('erro');
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  const porta = servidor.address().port;
  const baseUrl = `http://127.0.0.1:${porta}`;
  return {
    db,
    config,
    servidor,
    baseUrl,
    agora: () => new Date(agoraAtual),
    definirAgora: (data) => { agoraAtual = new Date(data); },
    avancar: (ms) => { agoraAtual = new Date(agoraAtual.getTime() + ms); },
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
      db.close();
    },
  };
}

export class Cliente {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  guardarCookies(resposta) {
    const linhas = typeof resposta.headers.getSetCookie === 'function'
      ? resposta.headers.getSetCookie()
      : (resposta.headers.get('set-cookie') ? [resposta.headers.get('set-cookie')] : []);
    for (const linha of linhas) {
      const par = linha.split(';')[0];
      const idx = par.indexOf('=');
      if (idx < 0) continue;
      const nome = par.slice(0, idx).trim();
      const valor = par.slice(idx + 1).trim();
      if (valor === '' || /Max-Age=0/i.test(linha)) this.cookies.delete(nome);
      else this.cookies.set(nome, valor);
    }
  }

  cabecalhoCookie() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async requisitar(caminho, { metodo = 'GET', corpo = null, cabecalhos = {} } = {}) {
    const headers = { ...cabecalhos };
    if (this.cookies.size > 0) headers.Cookie = this.cabecalhoCookie();
    if (corpo instanceof URLSearchParams) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    if (typeof corpo === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'text/plain; charset=utf-8';
    }
    const resposta = await fetch(`${this.baseUrl}${caminho}`, {
      method: metodo,
      headers,
      body: corpo,
      redirect: 'manual',
    });
    this.guardarCookies(resposta);
    const texto = await resposta.text();
    let json = null;
    if ((resposta.headers.get('content-type') || '').includes('application/json')) {
      try { json = JSON.parse(texto); } catch { json = null; }
    }
    return {
      status: resposta.status,
      headers: resposta.headers,
      texto,
      json,
      localizacao: resposta.headers.get('location'),
    };
  }

  get(caminho, cabecalhos) {
    return this.requisitar(caminho, { cabecalhos });
  }

  postForm(caminho, dados) {
    const params = dados instanceof URLSearchParams ? dados : new URLSearchParams(dados);
    return this.requisitar(caminho, { metodo: 'POST', corpo: params });
  }

  postJson(caminho, dados, cabecalhos = {}) {
    return this.requisitar(caminho, {
      metodo: 'POST',
      corpo: JSON.stringify(dados),
      cabecalhos: { 'Content-Type': 'application/json', ...cabecalhos },
    });
  }

  putJson(caminho, dados, cabecalhos = {}) {
    return this.requisitar(caminho, {
      metodo: 'PUT',
      corpo: JSON.stringify(dados),
      cabecalhos: { 'Content-Type': 'application/json', ...cabecalhos },
    });
  }

  async csrf(caminho = '/contato') {
    const r = await this.get(caminho);
    const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
    if (!m) throw new Error(`CSRF não encontrado em ${caminho} (status ${r.status})`);
    return m[1];
  }

  async entrar(email, senha, proximo = '') {
    const token = await this.csrf('/entrar');
    const dados = { _csrf: token, email, senha };
    if (proximo) dados.proximo = proximo;
    return this.postForm('/entrar', dados);
  }
}

export async function lerJson(resposta) {
  return resposta.json ?? JSON.parse(resposta.texto);
}
