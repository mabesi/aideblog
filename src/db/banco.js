import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';
import { semearBanco } from './seed.js';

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
  let info = null;
  if (semear) {
    info = semearBanco(db, { agora, senhaDono, senhas });
  }
  db.infoSeed = info;
  return db;
}

export function fecharBanco(db) {
  try {
    db.close();
  } catch {
    // banco já fechado
  }
}
