import {
  gerarHashSenha, verificarSenha, verificarSenhaAsync, executarScryptFalso, executarScryptFalsoAsync, LIMITE_SENHA,
} from '../lib/senha.js';

export { LIMITE_SENHA };

export const CARGOS = ['dono', 'moderador', 'membro'];
export const PERMISSOES = [
  { chave: 'artigos:ler', nome: 'Ler artigos' },
  { chave: 'artigos:escrever', nome: 'Escrever e editar artigos' },
  { chave: 'comentarios:escrever', nome: 'Enviar comentários' },
  { chave: 'moderacao:relatar', nome: 'Moderação: listar pendências, bloquear e relatar' },
];

export function listarUsuarios(db) {
  return db
    .prepare('SELECT id, nome, email, handle, cargo, criado_em FROM usuarios ORDER BY id ASC')
    .all();
}

export function obterUsuarioPorId(db, id) {
  return db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) || null;
}

export function obterUsuarioPorEmail(db, email) {
  return db.prepare('SELECT * FROM usuarios WHERE email = ? COLLATE NOCASE').get(String(email || '').trim()) || null;
}

export function obterUsuarioPorHandle(db, handle) {
  return db.prepare('SELECT * FROM usuarios WHERE handle = ?').get(String(handle || '').trim()) || null;
}

export function normalizarHandleUsuario(handle) {
  const limpo = String(handle || '').trim().toLowerCase();
  if (!limpo) return '';
  return limpo.startsWith('@') ? limpo : `@${limpo}`;
}

export function validarUsuario(db, dados = {}, { idAtual = null, exigirSenha = true } = {}) {
  const erros = {};
  const nome = String(dados.nome ?? '').trim();
  const email = String(dados.email ?? '').trim().toLowerCase();
  const handle = normalizarHandleUsuario(dados.handle);
  const cargo = String(dados.cargo ?? 'membro').trim().toLowerCase();
  const senha = String(dados.senha ?? '');

  if (!nome) erros.nome = 'Informe o nome.';
  else if (nome.length > 100) erros.nome = 'O nome precisa ter no máximo 100 caracteres.';

  if (!email) erros.email = 'Informe o e-mail.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = 'Informe um e-mail válido, como nome@exemplo.com.';
  else {
    const existente = obterUsuarioPorEmail(db, email);
    if (existente && Number(existente.id) !== Number(idAtual)) {
      erros.email = 'Já existe uma conta com este e-mail.';
    }
  }

  if (!handle) erros.handle = 'Informe o @ do perfil.';
  else if (!/^@[a-z0-9][a-z0-9._-]{1,30}$/.test(handle)) {
    erros.handle = 'Use só letras, números, ponto, hífen ou sublinhado no @, com 2 a 31 caracteres.';
  } else {
    const existente = obterUsuarioPorHandle(db, handle);
    if (existente && Number(existente.id) !== Number(idAtual)) {
      erros.handle = `O ${handle} já está em uso.`;
    }
  }

  if (!CARGOS.includes(cargo)) {
    erros.cargo = 'Escolha um cargo válido: dono, moderador ou membro.';
  }

  if (exigirSenha) {
    if (!senha) erros.senha = 'Informe uma senha.';
    else if (senha.length < 8) erros.senha = 'A senha precisa ter pelo menos 8 caracteres.';
    else if (senha.length > LIMITE_SENHA) {
      erros.senha = `A senha precisa ter no máximo ${LIMITE_SENHA} caracteres.`;
    }
  } else if (senha && senha.length < 8) {
    erros.senha = 'A senha precisa ter pelo menos 8 caracteres.';
  } else if (senha && senha.length > LIMITE_SENHA) {
    erros.senha = `A senha precisa ter no máximo ${LIMITE_SENHA} caracteres.`;
  }

  return { valores: { nome, email, handle, cargo, senha }, erros };
}

export function criarUsuario(db, dados, { agora = new Date() } = {}) {
  const { valores, erros } = validarUsuario(db, dados);
  if (Object.keys(erros).length > 0) return { usuario: null, erros, valores };

  const resultado = db
    .prepare(
      `INSERT INTO usuarios (nome, email, handle, senha_hash, cargo, criado_em)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      valores.nome,
      valores.email,
      valores.handle,
      gerarHashSenha(valores.senha),
      valores.cargo,
      agora.toISOString(),
    );
  return {
    usuario: obterUsuarioPorId(db, Number(resultado.lastInsertRowid)),
    erros: {},
    valores,
  };
}

export function autenticarUsuario(db, email, senha) {
  const texto = String(senha ?? '');
  if (texto.length > LIMITE_SENHA) return null;
  const usuario = obterUsuarioPorEmail(db, email);
  if (!usuario) {
    executarScryptFalso(texto);
    return null;
  }
  if (!verificarSenha(texto, usuario.senha_hash)) return null;
  return usuario;
}

export async function autenticarUsuarioAsync(db, email, senha) {
  const texto = String(senha ?? '');
  if (texto.length > LIMITE_SENHA) return null;
  const usuario = obterUsuarioPorEmail(db, email);
  if (!usuario) {
    await executarScryptFalsoAsync(texto);
    return null;
  }
  if (!(await verificarSenhaAsync(texto, usuario.senha_hash))) return null;
  return usuario;
}

export function contarDonos(db) {
  return Number(db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE cargo = 'dono'").get().n);
}

export function alterarCargoUsuario(db, id, cargo, { agora = new Date() } = {}) {
  const usuario = obterUsuarioPorId(db, id);
  if (!usuario) return { usuario: null, erro: 'Usuário não encontrado.' };
  if (!CARGOS.includes(cargo)) {
    return { usuario: null, erro: 'Escolha um cargo válido: dono, moderador ou membro.' };
  }
  if (usuario.cargo === 'dono' && cargo !== 'dono' && contarDonos(db) <= 1) {
    return { usuario: null, erro: 'O blog precisa continuar com pelo menos um dono.' };
  }
  db.prepare('UPDATE usuarios SET cargo = ? WHERE id = ?').run(cargo, id);
  return { usuario: obterUsuarioPorId(db, id), erro: null };
}

export function podeModerar(usuario) {
  return Boolean(usuario && (usuario.cargo === 'dono' || usuario.cargo === 'moderador'));
}

export function ehDono(usuario) {
  return Boolean(usuario && usuario.cargo === 'dono');
}
