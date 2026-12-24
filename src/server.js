import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { carregarConfig } from './config.js';
import { abrirBanco, fecharBanco } from './db/banco.js';
import { criarApp } from './app.js';
import { publicarAgendados } from './services/artigos.js';
import { processarBloqueiosExpirados } from './services/moderacao.js';
import { executarRetencao } from './services/retencao.js';

const config = carregarConfig();
const db = abrirBanco({
  arquivo: config.arquivoBanco,
  senhaDono: process.env.DONO_SENHA || undefined,
});
const manipulador = criarApp({ db, config });
function executarRetencaoPeriodica() {
  executarRetencao(db, {
    agora: new Date(),
    retencaoPerguntasDias: config.chatRetencaoPerguntasDias,
    retencaoMensagensContatoDias: config.contatoRetencaoDias,
    retencaoLogsChatDias: config.chatRetencaoLogsDias,
    janelaChatMinutos: config.chatJanelaMinutos,
  });
}
executarRetencaoPeriodica();

function registrarSenhaInicialDono() {
  if (!db.infoSeed || !db.infoSeed.senhaDonoGerada) return;
  const diretorioPadrao = config.arquivoBanco === ':memory:'
    ? os.tmpdir()
    : path.dirname(config.arquivoBanco);
  const arquivoSenha = process.env.DONO_SENHA_ARQUIVO
    || path.join(diretorioPadrao, 'dono-senha-inicial.txt');
  fs.mkdirSync(path.dirname(arquivoSenha), { recursive: true });
  fs.writeFileSync(arquivoSenha, `${db.infoSeed.senhaDonoGerada}\n`, {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'w',
  });
  try {
    fs.chmodSync(arquivoSenha, 0o600);
  } catch {
    // Mantém a gravação já protegida pelo mode em sistemas que ignoram chmod.
  }
  console.log(`Conta do dono criada: ${db.infoSeed.emailDono}`);
  console.log(`Senha inicial gravada em ${arquivoSenha} (permissão 600). Leia, guarde em local seguro e remova o arquivo.`);
}

registrarSenhaInicialDono();

const servidor = http.createServer((req, res) => {
  manipulador(req, res).catch((erro) => {
    console.error('Falha ao tratar requisição:', erro);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Deu erro no servidor. Tente de novo em instantes.');
  });
});

const temporizador = setInterval(() => {
  try {
    processarBloqueiosExpirados(db, new Date());
    publicarAgendados(db, new Date());
    executarRetencaoPeriodica();
  } catch (erro) {
    console.error('Falha na manutenção periódica:', erro);
  }
}, 30000);
temporizador.unref();

servidor.listen(config.porta, config.host, () => {
  console.log(`AideBlog rodando em http://localhost:${config.porta}`);
});

function encerrar() {
  servidor.close(() => {
    fecharBanco(db);
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
