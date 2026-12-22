import { criarChaveApi, gerarChaveApi } from '../src/services/chaves.js';

const args = process.argv.slice(2);
function opcao(nome, padrao = null) {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : padrao;
}

const assistente = opcao('assistente', '~jimmy');
const dono = opcao('dono', '@pliniomabesi');
const nome = opcao('nome', 'Chave da equipe');
const permissoes = opcao('permissoes', 'artigos:ler,artigos:escrever,comentarios:escrever');
const arquivo = opcao('banco', process.env.DB_PATH || 'data/aideblog.sqlite');

const db = (await import('../src/db/banco.js')).abrirBanco({ arquivo, semear: false });
const resultado = criarChaveApi(db, { nome, assistenteHandle: assistente, donoHandle: dono, permissoes: permissoes.split(',') });
if (resultado.erro) {
  console.error(resultado.erro);
  db.close();
  process.exit(1);
}
console.log('Chave criada. Copie agora; ela não aparece de novo:');
console.log(resultado.chave);
console.log(`Prefixo: ${resultado.registro.prefixo}`);
db.close();
