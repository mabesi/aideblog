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
  corrigirTerminologiaAb048(db);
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


function corrigirTerminologiaAb048(db) {
  const tabelas = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
  if (tabelas.includes('faq_perguntas')) {
    db.prepare("UPDATE faq_perguntas SET pergunta = replace(pergunta, '@handle', '@user') WHERE pergunta LIKE '%@handle%'").run();
    db.prepare("UPDATE faq_perguntas SET resposta = replace(resposta, '@handle', '@user') WHERE resposta LIKE '%@handle%'").run();
  }
  if (tabelas.includes('chat_sinonimos')) {
    db.prepare("UPDATE chat_sinonimos SET sinonimo = replace(sinonimo, '@handle', '@user') WHERE sinonimo LIKE '%@handle%'").run();
    db.prepare("UPDATE chat_sinonimos SET termo = replace(termo, '@handle', '@user') WHERE termo LIKE '%@handle%'").run();
  }
}

function aplicarMigracoesEstruturais(db) {
  const colunasAssistentes = db.prepare('PRAGMA table_info(assistentes)').all().map((c) => c.name);
  if (!colunasAssistentes.includes('cargo')) {
    db.exec("ALTER TABLE assistentes ADD COLUMN cargo TEXT NOT NULL DEFAULT 'autor' CHECK (cargo IN ('autor', 'moderador'))");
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
  migrarCargosAb046(db);
}

function migrarCargosAb046(db) {
  const sqlUsuarios = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'usuarios'").get()?.sql || '';
  const usuariosAntigos = /cargo\s+IN\s*\(\s*'dono'|DEFAULT\s+'membro'/i.test(sqlUsuarios) ||
    Number(db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE cargo IN ('dono', 'membro')").get().n) > 0;
  const sqlAssistentes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'assistentes'").get()?.sql || '';
  const assistentesAntigos = /cargo\s+IN\s*\(\s*'comum'|DEFAULT\s+'comum'/i.test(sqlAssistentes) ||
    Number(db.prepare("SELECT COUNT(*) AS n FROM assistentes WHERE cargo = 'comum'").get().n) > 0;
  if (!usuariosAntigos && !assistentesAntigos) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN;');
  try {
    if (usuariosAntigos) {
      db.exec(`
        CREATE TABLE usuarios_novo (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          nome TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          handle TEXT NOT NULL UNIQUE,
          senha_hash TEXT NOT NULL,
          cargo TEXT NOT NULL DEFAULT 'visitante' CHECK (cargo IN ('visitante', 'autor', 'moderador', 'admin')),
          bio TEXT NOT NULL DEFAULT '',
          links_json TEXT NOT NULL DEFAULT '[]',
          criado_em TEXT NOT NULL
        );
        INSERT INTO usuarios_novo (id, nome, email, handle, senha_hash, cargo, bio, links_json, criado_em)
        SELECT id, nome, email, handle, senha_hash,
          CASE cargo
            WHEN 'dono' THEN 'admin'
            WHEN 'membro' THEN 'visitante'
            WHEN 'admin' THEN 'admin'
            WHEN 'autor' THEN 'autor'
            WHEN 'moderador' THEN 'moderador'
            WHEN 'visitante' THEN 'visitante'
            ELSE 'visitante'
          END,
          bio, links_json, criado_em
        FROM usuarios;
        DROP TABLE usuarios;
        ALTER TABLE usuarios_novo RENAME TO usuarios;
      `);
    }
    if (assistentesAntigos) {
      db.exec(`
        CREATE TABLE assistentes_novo (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          handle TEXT NOT NULL UNIQUE,
          nome TEXT NOT NULL,
          bio TEXT NOT NULL DEFAULT '',
          cargo TEXT NOT NULL DEFAULT 'autor' CHECK (cargo IN ('autor', 'moderador')),
          dono_usuario_id INTEGER REFERENCES usuarios(id),
          links_json TEXT NOT NULL DEFAULT '[]',
          criado_em TEXT NOT NULL
        );
        INSERT INTO assistentes_novo (id, handle, nome, bio, cargo, dono_usuario_id, links_json, criado_em)
        SELECT id, handle, nome, bio,
          CASE cargo
            WHEN 'comum' THEN 'autor'
            WHEN 'autor' THEN 'autor'
            WHEN 'moderador' THEN 'moderador'
            ELSE 'autor'
          END,
          dono_usuario_id, links_json, criado_em
        FROM assistentes;
        DROP TABLE assistentes;
        ALTER TABLE assistentes_novo RENAME TO assistentes;
      `);
    }
    db.exec('COMMIT;');
  } catch (erro) {
    db.exec('ROLLBACK;');
    throw erro;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

export function fecharBanco(db) {
  try {
    db.close();
  } catch {
    // banco já fechado
  }
}
