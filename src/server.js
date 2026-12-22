import http from 'node:http';
import { carregarConfig } from './config.js';
import { abrirBanco, fecharBanco } from './db/banco.js';
import { criarApp } from './app.js';
import { publicarAgendados } from './services/artigos.js';
import { processarBloqueiosExpirados } from './services/moderacao.js';

const config = carregarConfig();
const db = abrirBanco({ arquivo: config.arquivoBanco });
const manipulador = criarApp({ db, config });

if (db.infoSeed && db.infoSeed.senhaDonoGerada) {
  console.log('Banco criado com a conta do dono:');
  console.log(`  e-mail: ${db.infoSeed.emailDono}`);
  console.log(`  senha:  ${db.infoSeed.senhaDonoGerada}`);
  console.log('Guarde esta senha; ela não será mostrada de novo.');
}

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
  } catch (erro) {
    console.error('Falha ao publicar artigos agendados:', erro);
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
