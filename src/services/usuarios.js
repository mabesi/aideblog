import {
  gerarHashSenha, verificarSenha, verificarSenhaAsync, executarScryptFalso, executarScryptFalsoAsync, LIMITE_SENHA,
} from '../lib/senha.js';
import { validarPerfilAutor } from './perfis.js';

export { LIMITE_SENHA };

export const CARGOS = ['visitante', 'autor', 'moderador', 'admin'];
export const PERMISSOES = [
  { chave: 'artigos:ler', nome: 'Ler artigos' },
  { chave: 'artigos:escrever', nome: 'Escrever e editar artigos' },
  { chave: 'comentarios:escrever', nome: 'Enviar comentários' },
  { chave: 'moderacao:relatar', nome: 'Moderação: listar pendências, bloquear e relatar' },
];

export function listarUsuarios(db) {
  return db
    .prepare(
      `SELECT u.id, u.nome, u.email, u.handle, u.cargo, u.criado_em,
              av.atualizado_em AS avatar_em,
              (SELECT COUNT(*) FROM assistentes a WHERE a.dono_usuario_id = u.id) AS total_assistentes
       FROM usuarios u
       LEFT JOIN avatares av ON av.tipo = 'usuario' AND av.ref_id = u.id
       ORDER BY u.id ASC`,
    )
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
  const cargo = String(dados.cargo ?? 'visitante').trim().toLowerCase();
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

  if (!handle) erros.handle = 'Informe o @user do perfil.';
  else if (!/^@[a-z0-9][a-z0-9._-]{1,30}$/.test(handle)) {
    erros.handle = 'Use só letras, números, ponto, hífen ou sublinhado no @user, com 2 a 31 caracteres.';
  } else {
    const existente = obterUsuarioPorHandle(db, handle);
    if (existente && Number(existente.id) !== Number(idAtual)) {
      erros.handle = `O ${handle} já está em uso.`;
    }
  }

  if (!CARGOS.includes(cargo)) {
    erros.cargo = 'Escolha um cargo válido: visitante, autor, moderador ou admin.';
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

export function contarAdmins(db) {
  return Number(db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE cargo = 'admin'").get().n);
}

export const contarDonos = contarAdmins;

export function alterarCargoUsuario(db, id, cargo, { agora = new Date() } = {}) {
  const usuario = obterUsuarioPorId(db, id);
  if (!usuario) return { usuario: null, erro: 'Usuário não encontrado.' };
  const cargoFinal = String(cargo ?? '').trim().toLowerCase();
  if (!CARGOS.includes(cargoFinal)) {
    return { usuario: null, erro: 'Escolha um cargo válido: visitante, autor, moderador ou admin.' };
  }
  if (usuario.cargo === 'admin' && cargoFinal !== 'admin' && contarAdmins(db) <= 1) {
    return { usuario: null, erro: 'O blog precisa continuar com pelo menos um admin.' };
  }
  db.prepare('UPDATE usuarios SET cargo = ? WHERE id = ?').run(cargoFinal, id);
  return { usuario: obterUsuarioPorId(db, id), erro: null };
}

export function atualizarUsuario(db, id, dados = {}, { agora = new Date() } = {}) {
  const atual = obterUsuarioPorId(db, id);
  if (!atual) return { usuario: null, erros: { _geral: 'Usuário não encontrado.' }, valores: {} };
  const mesclado = {
    nome: dados.nome !== undefined ? dados.nome : atual.nome,
    email: dados.email !== undefined ? dados.email : atual.email,
    handle: dados.handle !== undefined ? dados.handle : atual.handle,
    cargo: dados.cargo !== undefined ? dados.cargo : atual.cargo,
    senha: dados.senha ?? '',
    bio: dados.bio !== undefined ? dados.bio : atual.bio,
    links: dados.links !== undefined ? dados.links : atual.links_json,
  };
  const { valores, erros } = validarUsuario(db, mesclado, { idAtual: atual.id, exigirSenha: false });
  const perfil = validarPerfilAutor({ bio: mesclado.bio, links: mesclado.links });
  Object.assign(erros, perfil.erros);
  if (atual.cargo === 'admin' && valores.cargo !== 'admin' && contarAdmins(db) <= 1) {
    erros.cargo = 'O blog precisa continuar com pelo menos um admin.';
  }
  if (Object.keys(erros).length > 0) return { usuario: atual, erros, valores: mesclado };

  const senhaHash = valores.senha ? gerarHashSenha(valores.senha) : atual.senha_hash;
  db.prepare(
    `UPDATE usuarios SET nome = ?, email = ?, handle = ?, cargo = ?, bio = ?, links_json = ?, senha_hash = ? WHERE id = ?`,
  ).run(
    valores.nome,
    valores.email,
    valores.handle,
    valores.cargo,
    perfil.valores.bio,
    JSON.stringify(perfil.valores.links),
    senhaHash,
    atual.id,
  );
  return { usuario: obterUsuarioPorId(db, atual.id), erros: {}, valores: mesclado };
}

export async function alterarSenhaUsuario(db, id, dados = {}) {
  const usuario = obterUsuarioPorId(db, id);
  if (!usuario) return { ok: false, erros: { _geral: 'Usuário não encontrado.' } };
  const atual = String(dados.senhaAtual ?? dados.senha_atual ?? '');
  const nova = String(dados.novaSenha ?? dados.nova_senha ?? dados.senha_nova ?? '');
  const confirmar = String(dados.confirmarSenha ?? dados.confirmar_senha ?? dados.senha_confirma ?? '');
  const erros = {};
  if (!atual) erros.senha_atual = 'Informe sua senha atual.';
  if (!nova) erros.nova_senha = 'Informe a nova senha.';
  else if (nova.length < 8) erros.nova_senha = 'A nova senha precisa ter pelo menos 8 caracteres.';
  else if (nova.length > LIMITE_SENHA) erros.nova_senha = `A nova senha precisa ter no máximo ${LIMITE_SENHA} caracteres.`;
  if (!confirmar) erros.confirmar_senha = 'Confirme a nova senha.';
  else if (nova && confirmar !== nova) erros.confirmar_senha = 'A confirmação não confere com a nova senha.';
  if (atual) {
    if (atual.length > LIMITE_SENHA) erros.senha_atual = 'A senha atual está incorreta.';
    else if (!(await verificarSenhaAsync(atual, usuario.senha_hash))) {
      erros.senha_atual = 'A senha atual está incorreta.';
    }
  }
  if (Object.keys(erros).length > 0) return { ok: false, erros };
  db.prepare('UPDATE usuarios SET senha_hash = ? WHERE id = ?').run(gerarHashSenha(nova), usuario.id);
  return { ok: true, erros: {} };
}

export function podeModerar(usuario) {
  return Boolean(usuario && (usuario.cargo === 'admin' || usuario.cargo === 'moderador'));
}

export function ehAdmin(usuario) {
  return Boolean(usuario && usuario.cargo === 'admin');
}

export const ehDono = ehAdmin;
