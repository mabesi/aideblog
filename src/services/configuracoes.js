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
