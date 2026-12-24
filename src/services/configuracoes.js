export const CARDS_HOME = [
  { chave: 'conectar', nome: 'Convite para conectar' },
  { chave: 'menu', nome: 'Menu do site' },
  { chave: 'recentes', nome: 'Artigos recentes' },
  { chave: 'populares', nome: 'Artigos populares' },
  { chave: 'categorias', nome: 'Categorias' },
  { chave: 'tags', nome: 'Nuvem de tags' },
  { chave: 'arquivo', nome: 'Arquivo' },
];

const PADRAO_CARDS = Object.fromEntries(CARDS_HOME.map((c) => [c.chave, true]));

export const REDES_CHAVES = [
  { chave: 'instagram', nome: 'Instagram' },
  { chave: 'youtube', nome: 'YouTube' },
  { chave: 'x', nome: 'X' },
  { chave: 'discord', nome: 'Discord' },
  { chave: 'facebook', nome: 'Facebook' },
  { chave: 'linkedin', nome: 'LinkedIn' },
  { chave: 'tiktok', nome: 'TikTok' },
];

export function obterRedesSociais(db, config = {}) {
  const base = config.redes || {};
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'redes_sociais'").get();
  let salvo = {};
  if (linha) {
    try {
      const parsed = JSON.parse(linha.valor);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) salvo = parsed;
    } catch {
      salvo = {};
    }
  }
  const resultado = {};
  for (const { chave } of REDES_CHAVES) {
    if (Object.prototype.hasOwnProperty.call(salvo, chave) && typeof salvo[chave] === 'string') {
      resultado[chave] = salvo[chave] || '#';
    } else {
      resultado[chave] = base[chave] || '#';
    }
  }
  return resultado;
}

export function validarRedesSociais(dados = {}) {
  const erros = {};
  const valores = {};
  for (const { chave, nome } of REDES_CHAVES) {
    const valor = String(dados[chave] ?? '').trim();
    if (!valor) {
      valores[chave] = '';
      continue;
    }
    if (valor.length > 300) {
      erros[chave] = `O endereço de ${nome} precisa ter no máximo 300 caracteres.`;
      valores[chave] = valor;
      continue;
    }
    let valido = false;
    try {
      const url = new URL(valor);
      valido = url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      valido = false;
    }
    if (!valido) {
      erros[chave] = `Informe um endereço http ou https válido para ${nome}.`;
      valores[chave] = valor;
      continue;
    }
    valores[chave] = valor;
  }
  return { valores, erros };
}

export function salvarRedesSociais(db, valores) {
  db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES ('redes_sociais', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
  ).run(JSON.stringify(valores));
  return valores;
}

export function obterCardsHome(db) {
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'cards_home'").get();
  if (!linha) return { ...PADRAO_CARDS };
  try {
    const salvo = JSON.parse(linha.valor);
    return { ...PADRAO_CARDS, ...salvo };
  } catch {
    return { ...PADRAO_CARDS };
  }
}

export function salvarCardsHome(db, valores = {}) {
  const atuais = obterCardsHome(db);
  const novo = { ...atuais };
  for (const card of CARDS_HOME) {
    novo[card.chave] = Boolean(valores[card.chave]);
  }
  db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES ('cards_home', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
  ).run(JSON.stringify(novo));
  return novo;
}
