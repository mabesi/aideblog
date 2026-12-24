import { sha256 } from '../lib/senha.js';

const ESTADOS_POR_BANCO = new WeakMap();
const MAX_CHAVES = 8192;
const JANELA_LIMPEZA_MS = 24 * 3600 * 1000;

function estadoDoBanco(db) {
  if (!ESTADOS_POR_BANCO.has(db)) {
    ESTADOS_POR_BANCO.set(db, { porChave: new Map() });
  }
  return ESTADOS_POR_BANCO.get(db);
}

export function formatarEsperaEscrita(segundos) {
  const total = Math.max(1, Math.ceil(Number(segundos) || 0));
  const minutos = Math.floor(total / 60);
  const restantes = total % 60;
  if (minutos > 0 && restantes > 0) return `${minutos} min e ${restantes} s`;
  if (minutos > 0) return `${minutos} min`;
  return `${restantes} s`;
}

/**
 * Verifica todas as definições antes de consumir qualquer uma delas.
 * Cada definição é { escopo, chave, limite, janelaMinutos }.
 */
export function consumirLimitesEscrita(db, definicoes = [], { agora = new Date() } = {}) {
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const estado = estadoDoBanco(db);
  const avaliacoes = [];
  for (const definicao of Array.isArray(definicoes) ? definicoes : []) {
    if (!definicao) continue;
    const escopo = String(definicao.escopo || 'escrita');
    const limite = Math.max(1, Number(definicao.limite) || 1);
    const janelaMinutos = Math.max(1, Number(definicao.janelaMinutos) || 10);
    const janelaMs = janelaMinutos * 60000;
    const chave = sha256(`${escopo}:${String(definicao.chave ?? '')}`);
    let bucket = estado.porChave.get(chave);
    if (!bucket) {
      bucket = { marcas: [] };
      estado.porChave.set(chave, bucket);
    }
    bucket.marcas = bucket.marcas.filter((marca) => marca > agoraMs - janelaMs);
    if (bucket.marcas.length >= limite) {
      const maisAntiga = bucket.marcas[0];
      const esperaSegundos = Math.max(1, Math.ceil((maisAntiga + janelaMs - agoraMs) / 1000));
      avaliacoes.push({ bloqueado: true, escopo, esperaSegundos });
    } else {
      avaliacoes.push({ bloqueado: false, bucket });
    }
  }
  const bloqueio = avaliacoes.find((item) => item.bloqueado);
  if (bloqueio) {
    return {
      permitido: false,
      escopo: bloqueio.escopo,
      esperaSegundos: bloqueio.esperaSegundos,
    };
  }
  for (const avaliacao of avaliacoes) {
    if (avaliacao.bucket) avaliacao.bucket.marcas.push(agoraMs);
  }
  if (estado.porChave.size > MAX_CHAVES) {
    for (const [chave, bucket] of estado.porChave) {
      const ultima = bucket.marcas[bucket.marcas.length - 1];
      if (!ultima || ultima < agoraMs - JANELA_LIMPEZA_MS) estado.porChave.delete(chave);
      if (estado.porChave.size <= MAX_CHAVES) break;
    }
    while (estado.porChave.size > MAX_CHAVES) {
      const chave = estado.porChave.keys().next().value;
      if (chave === undefined) break;
      estado.porChave.delete(chave);
    }
  }
  return { permitido: true, escopo: '', esperaSegundos: 0 };
}
