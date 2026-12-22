import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';
import { semearBanco } from './seed.js';
import { aplicarMigracoesDeDados, garantirFaqInicial } from './migracoes.js';

export function abrirBanco({
  arquivo = ':memory:',
  semear = true,
  agora = new Date(),
  senhaDono,
  senhas,
} = {}) {
  if (arquivo !== ':memory:') {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  }
  const db = new DatabaseSync(arquivo);
  db.exec('PRAGMA foreign_keys = ON;');
  if (arquivo !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA_SQL);
  aplicarMigracoesEstruturais(db);
  let info = null;
  if (semear) {
    info = semearBanco(db, { agora, senhaDono, senhas });
  }
  db.infoMigracaoCategorias = aplicarMigracoesDeDados(db, { agora });
  db.infoFaqInicial = garantirFaqInicial(db, { agora });
  db.infoSeed = info;
  return db;
}

function aplicarMigracoesEstruturais(db) {
  const colunasAssistentes = db.prepare('PRAGMA table_info(assistentes)').all().map((c) => c.name);
  if (!colunasAssistentes.includes('cargo')) {
    db.exec("ALTER TABLE assistentes ADD COLUMN cargo TEXT NOT NULL DEFAULT 'comum' CHECK (cargo IN ('comum', 'moderador'))");
  }
  const colunasCategorias = db.prepare('PRAGMA table_info(categorias)').all().map((c) => c.name);
  if (!colunasCategorias.includes('capa_url')) {
    db.exec('ALTER TABLE categorias ADD COLUMN capa_url TEXT');
  }
}

export function fecharBanco(db) {
  try {
    db.close();
  } catch {
    // banco já fechado
  }
}
