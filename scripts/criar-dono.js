import { abrirBanco } from '../src/db/banco.js';

const args = process.argv.slice(2);
function opcao(nome, padrao = null) {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : padrao;
}

const email = opcao('email', process.env.DONO_EMAIL);
const senha = opcao('senha', process.env.DONO_SENHA);
const nome = opcao('nome', 'Dono do blog');
const handle = opcao('handle', '@dono');
const arquivo = opcao('banco', process.env.DB_PATH || 'data/aideblog.sqlite');

if (!email || !senha) {
  console.error('Uso: npm run criar-dono -- --email dono@exemplo.com --senha "uma-senha-forte" [--nome "Nome"] [--handle @handle]');
  console.error('Ou defina DONO_EMAIL e DONO_SENHA no ambiente.');
  process.exit(1);
}
if (senha.length < 8) {
  console.error('A senha precisa ter pelo menos 8 caracteres.');
  process.exit(1);
}
if (senha.length > 128) {
  console.error('A senha precisa ter no máximo 128 caracteres.');
  process.exit(1);
}

const db = abrirBanco({ arquivo, semear: false });
const { gerarHashSenha } = await import('../src/lib/senha.js');
const normalizarHandle = (h) => {
  const t = String(h || '').trim().toLowerCase();
  return t.startsWith('@') ? t : `@${t}`;
};
const handleFinal = normalizarHandle(handle);
const existente = db.prepare('SELECT id FROM usuarios WHERE email = ? COLLATE NOCASE').get(String(email).trim().toLowerCase());
if (existente) {
  db.prepare('UPDATE usuarios SET nome = ?, handle = ?, senha_hash = ?, cargo = ? WHERE id = ?').run(
    nome.trim(),
    handleFinal,
    gerarHashSenha(senha),
    'admin',
    existente.id,
  );
  console.log(`Conta do dono atualizada: ${email} (${handleFinal})`);
} else {
  db.prepare(
    "INSERT INTO usuarios (nome, email, handle, senha_hash, cargo, criado_em) VALUES (?, ?, ?, ?, 'admin', ?)",
  ).run(nome.trim(), String(email).trim().toLowerCase(), handleFinal, gerarHashSenha(senha), new Date().toISOString());
  console.log(`Conta do dono criada: ${email} (${handleFinal})`);
}
db.close();
