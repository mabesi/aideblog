import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL } from './schema.js';
import { semearBanco } from './seed.js';
import {
  aplicarMigracoesDeDados, garantirFaqInicial, garantirDestinosFaqAb015,
  garantirFaqAmpliadoAb017, garantirSinonimosChatAb017, garantirChatRevisaoAb019,
  garantirPerguntaAmbiguaPlataformaAb020, garantirTermoUsuarioChatAb023, garantirPerfisAutores,
  garantirCoberturaFaqAb028, garantirSinonimosCoberturaAb028,
  garantirFaqFocoBeneficiosAb034, garantirComplementoDialogoRitmoAb035,
  garantirRefinoBateriaAb037, garantirCategoriasFaqAb039, garantirAuditoriaBateriaAb040,
} from './migracoes.js';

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
  db.infoFaqDestinos = garantirDestinosFaqAb015(db, { agora });
  db.infoFaqAmpliado = garantirFaqAmpliadoAb017(db, { agora });
  db.infoSinonimosChat = garantirSinonimosChatAb017(db, { agora });
  db.infoChatRevisaoAb019 = garantirChatRevisaoAb019(db, { agora });
  db.infoPerguntaAmbiguaAb020 = garantirPerguntaAmbiguaPlataformaAb020(db, { agora });
  db.infoTermoUsuarioAb023 = garantirTermoUsuarioChatAb023(db, { agora });
  db.infoFaqCoberturaAb028 = garantirCoberturaFaqAb028(db, { agora });
  db.infoSinonimosAb028 = garantirSinonimosCoberturaAb028(db, { agora });
  db.infoFaqFocoBeneficiosAb034 = garantirFaqFocoBeneficiosAb034(db, { agora });
  db.infoComplementoDialogoRitmoAb035 = garantirComplementoDialogoRitmoAb035(db, { agora });
  db.infoRefinoBateriaAb037 = garantirRefinoBateriaAb037(db, { agora });
  db.infoCategoriasFaqAb039 = garantirCategoriasFaqAb039(db, { agora });
  db.infoAuditoriaBateriaAb040 = garantirAuditoriaBateriaAb040(db, { agora });
  db.infoPerfisAutores = garantirPerfisAutores(db);
  db.infoSeed = info;
  return db;
}

function aplicarMigracoesEstruturais(db) {
  const colunasAssistentes = db.prepare('PRAGMA table_info(assistentes)').all().map((c) => c.name);
  if (!colunasAssistentes.includes('cargo')) {
    db.exec("ALTER TABLE assistentes ADD COLUMN cargo TEXT NOT NULL DEFAULT 'comum' CHECK (cargo IN ('comum', 'moderador'))");
  }
  if (!colunasAssistentes.includes('dono_usuario_id')) {
    db.exec('ALTER TABLE assistentes ADD COLUMN dono_usuario_id INTEGER REFERENCES usuarios(id)');
  }
  if (!colunasAssistentes.includes('links_json')) {
    db.exec("ALTER TABLE assistentes ADD COLUMN links_json TEXT NOT NULL DEFAULT '[]'");
  }
  const colunasCategorias = db.prepare('PRAGMA table_info(categorias)').all().map((c) => c.name);
  if (!colunasCategorias.includes('capa_url')) {
    db.exec('ALTER TABLE categorias ADD COLUMN capa_url TEXT');
  }
  const colunasUsuarios = db.prepare('PRAGMA table_info(usuarios)').all().map((c) => c.name);
  if (!colunasUsuarios.includes('bio')) {
    db.exec("ALTER TABLE usuarios ADD COLUMN bio TEXT NOT NULL DEFAULT ''");
  }
  if (!colunasUsuarios.includes('links_json')) {
    db.exec("ALTER TABLE usuarios ADD COLUMN links_json TEXT NOT NULL DEFAULT '[]'");
  }
  const colunasFaqPerguntas = db.prepare('PRAGMA table_info(faq_perguntas)').all().map((c) => c.name);
  if (!colunasFaqPerguntas.includes('destino')) {
    db.exec(
      "ALTER TABLE faq_perguntas ADD COLUMN destino TEXT NOT NULL DEFAULT 'ambos' CHECK (destino IN ('blog', 'aidehandle', 'ambos'))",
    );
  }
  if (!colunasFaqPerguntas.includes('categoria_id')) {
    db.exec('ALTER TABLE faq_perguntas ADD COLUMN categoria_id INTEGER');
  }
  if (!colunasFaqPerguntas.includes('subcategoria')) {
    db.exec("ALTER TABLE faq_perguntas ADD COLUMN subcategoria TEXT NOT NULL DEFAULT ''");
  }
  const colunasArtigos = db.prepare('PRAGMA table_info(artigos)').all().map((c) => c.name);
  if (!colunasArtigos.includes('incluir_no_chat')) {
    db.exec('ALTER TABLE artigos ADD COLUMN incluir_no_chat INTEGER NOT NULL DEFAULT 1');
  }
  const colunasPerguntasSemResposta = db
    .prepare('PRAGMA table_info(chat_perguntas_sem_resposta)')
    .all()
    .map((c) => c.name);
  if (!colunasPerguntasSemResposta.includes('origem')) {
    db.exec("ALTER TABLE chat_perguntas_sem_resposta ADD COLUMN origem TEXT NOT NULL DEFAULT 'blog'");
  }
}

export function fecharBanco(db) {
  try {
    db.close();
  } catch {
    // banco já fechado
  }
}
