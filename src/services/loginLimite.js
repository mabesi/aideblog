import { sha256 } from '../lib/senha.js';

const ESTADOS_POR_BANCO = new WeakMap();
const MAX_CHAVES = 4096;
const MAX_BLOQUEIO_MS = 24 * 3600 * 1000;

function estadoDoBanco(db) {
  if (!ESTADOS_POR_BANCO.has(db)) {
    ESTADOS_POR_BANCO.set(db, { porEmail: new Map(), porIp: new Map() });
  }
  return ESTADOS_POR_BANCO.get(db);
}

function normalizarEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

function chaveEmail(email) {
  return sha256(`login-email:${normalizarEmail(email)}`);
}

function chaveIp(ip) {
  return sha256(`login-ip:${String(ip || 'desconhecido')}`);
}

function opcoesLogin(config = {}) {
  const maxTentativas = Math.max(1, Number(config.loginMaxTentativas ?? 5) || 5);
  const janelaMinutos = Math.max(1, Number(config.loginJanelaMinutos ?? 10) || 10);
  const bloqueioSegundos = Math.max(1, Number(config.loginBloqueioSegundos ?? 60) || 60);
  const atrasoBaseMs = Number.isFinite(Number(config.loginAtrasoBaseMs))
    ? Math.max(0, Number(config.loginAtrasoBaseMs))
    : 50;
  return {
    maxTentativas,
    janelaMs: janelaMinutos * 60000,
    bloqueioMs: bloqueioSegundos * 1000,
    atrasoBaseMs,
  };
}

function podarMapa(mapa, agoraMs, janelaMs) {
  for (const [chave, bucket] of mapa) {
    if (bucket.bloqueadoAte > agoraMs) continue;
    if (bucket.bloqueadoAte > 0) {
      bucket.bloqueadoAte = 0;
      bucket.falhas = [];
    }
    bucket.falhas = bucket.falhas.filter((instante) => instante > agoraMs - janelaMs);
    if (bucket.falhas.length === 0) mapa.delete(chave);
  }
  while (mapa.size > MAX_CHAVES) {
    const maisAntiga = mapa.keys().next().value;
    if (maisAntiga === undefined) break;
    mapa.delete(maisAntiga);
  }
}

function bucketBloqueado(mapa, chave, agoraMs) {
  const bucket = mapa.get(chave);
  if (!bucket || !bucket.bloqueadoAte || bucket.bloqueadoAte <= agoraMs) return 0;
  return bucket.bloqueadoAte;
}

export function verificarBloqueioLogin(db, { email, ip, agora = new Date(), config = {} } = {}) {
  const { janelaMs } = opcoesLogin(config);
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const estado = estadoDoBanco(db);
  podarMapa(estado.porEmail, agoraMs, janelaMs);
  podarMapa(estado.porIp, agoraMs, janelaMs);
  const bloqueioEmail = bucketBloqueado(estado.porEmail, chaveEmail(email), agoraMs);
  const bloqueioIp = bucketBloqueado(estado.porIp, chaveIp(ip), agoraMs);
  const bloqueadoAte = Math.max(bloqueioEmail, bloqueioIp);
  if (bloqueadoAte > agoraMs) {
    return {
      bloqueado: true,
      esperaSegundos: Math.max(1, Math.ceil((bloqueadoAte - agoraMs) / 1000)),
    };
  }
  return { bloqueado: false, esperaSegundos: 0 };
}

export function registrarFalhaLogin(db, { email, ip, agora = new Date(), config = {} } = {}) {
  const opcoes = opcoesLogin(config);
  const agoraMs = (agora instanceof Date ? agora : new Date(agora)).getTime();
  const estado = estadoDoBanco(db);
  podarMapa(estado.porEmail, agoraMs, opcoes.janelaMs);
  podarMapa(estado.porIp, agoraMs, opcoes.janelaMs);

  let totalFalhas = 0;
  let bloqueadoAte = 0;
  const registrar = (mapa, chave) => {
    let bucket = mapa.get(chave);
    if (!bucket) {
      bucket = { falhas: [], bloqueadoAte: 0, bloqueios: 0 };
      mapa.set(chave, bucket);
    }
    bucket.falhas.push(agoraMs);
    totalFalhas = Math.max(totalFalhas, bucket.falhas.length);
    if (bucket.falhas.length >= opcoes.maxTentativas) {
      bucket.bloqueios += 1;
      const fator = 2 ** Math.min(bucket.bloqueios - 1, 4);
      bucket.bloqueadoAte = agoraMs + Math.min(opcoes.bloqueioMs * fator, MAX_BLOQUEIO_MS);
      bucket.falhas = [];
    }
    bloqueadoAte = Math.max(bloqueadoAte, bucket.bloqueadoAte);
  };

  registrar(estado.porEmail, chaveEmail(email));
  registrar(estado.porIp, chaveIp(ip));

  const atrasoMs = opcoes.atrasoBaseMs > 0
    ? Math.min(800, opcoes.atrasoBaseMs * 2 ** Math.max(0, totalFalhas - 1))
    : 0;
  const bloqueado = bloqueadoAte > agoraMs;
  return {
    bloqueado,
    esperaSegundos: bloqueado ? Math.max(1, Math.ceil((bloqueadoAte - agoraMs) / 1000)) : 0,
    atrasoMs,
  };
}

export function limparFalhasLogin(db, { email, ip } = {}) {
  const estado = estadoDoBanco(db);
  estado.porEmail.delete(chaveEmail(email));
  estado.porIp.delete(chaveIp(ip));
}

