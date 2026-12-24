export const LIMITE_BIO_PERFIL = 400;
export const LIMITE_LINKS_PERFIL = 5;
export const LIMITE_ROTULO_LINK = 60;
export const LIMITE_URL_LINK = 300;

function textoDaEntradaLinks(entrada) {
  if (Array.isArray(entrada)) {
    return entrada
      .map((item) => {
        if (typeof item === 'string') return item;
        if (!item || typeof item !== 'object') return '';
        const rotulo = String(item.rotulo ?? '').trim();
        const url = String(item.url ?? '').trim();
        return rotulo ? `${rotulo} | ${url}` : url;
      })
      .filter((linha) => linha.trim())
      .join('\n');
  }
  return String(entrada ?? '');
}

function linkHttpValido(url) {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const analisada = new URL(url);
    return (analisada.protocol === 'http:' || analisada.protocol === 'https:') && Boolean(analisada.hostname);
  } catch {
    return false;
  }
}

export function validarPerfilAutor(dados = {}) {
  const erros = {};
  const bio = String(dados.bio ?? '').trim().replace(/\r\n/g, '\n');
  if (bio.length > LIMITE_BIO_PERFIL) {
    erros.bio = `A descrição do perfil precisa ter no máximo ${LIMITE_BIO_PERFIL} caracteres.`;
  }

  const textoOriginal = textoDaEntradaLinks(dados.links);
  const linhas = textoOriginal
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter(Boolean);
  const links = [];
  const linhasNormalizadas = [];

  if (linhas.length > LIMITE_LINKS_PERFIL) {
    erros.links = `Use no máximo ${LIMITE_LINKS_PERFIL} links no perfil.`;
  } else {
    for (let indice = 0; indice < linhas.length; indice += 1) {
      const numero = indice + 1;
      const linha = linhas[indice];
      const separador = linha.indexOf('|');
      let rotulo = '';
      let url = linha;
      if (separador >= 0) {
        rotulo = linha.slice(0, separador).trim().replace(/\s+/g, ' ');
        url = linha.slice(separador + 1).trim();
      }
      if (rotulo.length > LIMITE_ROTULO_LINK) {
        erros.links = `O rótulo do link na linha ${numero} precisa ter no máximo ${LIMITE_ROTULO_LINK} caracteres.`;
        break;
      }
      if (!url) {
        erros.links = `Na linha ${numero}, informe o endereço do link depois de | ou apenas o endereço completo.`;
        break;
      }
      if (url.length > LIMITE_URL_LINK) {
        erros.links = `O endereço do link na linha ${numero} precisa ter no máximo ${LIMITE_URL_LINK} caracteres.`;
        break;
      }
      if (!linkHttpValido(url)) {
        erros.links = `Na linha ${numero}, informe um link completo começando por https:// ou http://.`;
        break;
      }
      links.push({ rotulo, url });
      linhasNormalizadas.push(rotulo ? `${rotulo} | ${url}` : url);
    }
  }

  return {
    valores: {
      bio,
      links: Object.keys(erros).length === 0 ? links : [],
      linksTexto: linhasNormalizadas.join('\n'),
    },
    erros,
  };
}

export function linksDoPerfil(perfil) {
  let lista = perfil?.links_json;
  if (typeof lista === 'string') {
    try {
      lista = JSON.parse(lista);
    } catch {
      lista = [];
    }
  }
  if (!Array.isArray(lista)) return [];
  const links = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const url = String(item.url ?? '').trim();
    if (!linkHttpValido(url)) continue;
    const rotuloBruto = String(item.rotulo ?? '').trim().replace(/\s+/g, ' ');
    const rotulo = (rotuloBruto || url).slice(0, LIMITE_ROTULO_LINK);
    links.push({ rotulo, url: url.slice(0, LIMITE_URL_LINK) });
    if (links.length >= LIMITE_LINKS_PERFIL) break;
  }
  return links;
}

export function formatarLinksParaFormulario(linksOuPerfil) {
  const perfil =
    linksOuPerfil && typeof linksOuPerfil === 'object' && !Array.isArray(linksOuPerfil) && 'links_json' in linksOuPerfil
      ? linksOuPerfil
      : { links_json: linksOuPerfil };
  const links = linksDoPerfil(perfil);
  return links
    .map((link) => {
      if (link.rotulo === link.url) return link.url;
      return `${link.rotulo} | ${link.url}`;
    })
    .join('\n');
}

export function atualizarPerfilUsuario(db, id, dados = {}) {
  const existente = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
  if (!existente) {
    return {
      usuario: null,
      erros: { _geral: 'Usuário não encontrado.' },
      valores: { bio: '', links: [], linksTexto: '' },
    };
  }
  const { valores, erros } = validarPerfilAutor(dados);
  if (Object.keys(erros).length > 0) return { usuario: existente, erros, valores };
  db.prepare('UPDATE usuarios SET bio = ?, links_json = ? WHERE id = ?').run(
    valores.bio,
    JSON.stringify(valores.links),
    id,
  );
  return {
    usuario: db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id),
    erros: {},
    valores,
  };
}

export function atualizarPerfilAssistente(db, id, dados = {}) {
  const existente = db.prepare('SELECT * FROM assistentes WHERE id = ?').get(id);
  if (!existente) {
    return {
      assistente: null,
      erros: { _geral: 'Assistente não encontrado.' },
      valores: { bio: '', links: [], linksTexto: '' },
    };
  }
  const { valores, erros } = validarPerfilAutor(dados);
  if (Object.keys(erros).length > 0) return { assistente: existente, erros, valores };
  db.prepare('UPDATE assistentes SET bio = ?, links_json = ? WHERE id = ?').run(
    valores.bio,
    JSON.stringify(valores.links),
    id,
  );
  return {
    assistente: db.prepare('SELECT * FROM assistentes WHERE id = ?').get(id),
    erros: {},
    valores,
  };
}

export function listarAssistentesComDono(db, { donoUsuarioId = null } = {}) {
  const base = `SELECT a.*, u.handle AS dono_handle, u.nome AS dono_nome,
      av.atualizado_em AS avatar_em
    FROM assistentes a
    LEFT JOIN usuarios u ON u.id = a.dono_usuario_id
    LEFT JOIN avatares av ON av.tipo = 'assistente' AND av.ref_id = a.id`;
  if (donoUsuarioId !== null && donoUsuarioId !== undefined) {
    return db
      .prepare(`${base} WHERE a.dono_usuario_id = ? ORDER BY a.nome COLLATE NOCASE ASC`)
      .all(donoUsuarioId);
  }
  return db.prepare(`${base} ORDER BY a.nome COLLATE NOCASE ASC`).all();
}

export function resolverPerfilAutor(db, entrada) {
  const bruto = String(entrada ?? '').trim();
  if (!bruto) return null;
  const primeiro = bruto[0];
  const comPrefixo = primeiro === '~' || primeiro === '@';
  const base = (comPrefixo ? bruto.slice(1) : bruto).toLowerCase();
  if (!base) return null;

  const buscarAssistente = db.prepare(
    `SELECT a.*, u.handle AS dono_handle, u.nome AS dono_nome,
            av.atualizado_em AS avatar_em, avu.atualizado_em AS dono_avatar_em
     FROM assistentes a
     LEFT JOIN usuarios u ON u.id = a.dono_usuario_id
     LEFT JOIN avatares av ON av.tipo = 'assistente' AND av.ref_id = a.id
     LEFT JOIN avatares avu ON avu.tipo = 'usuario' AND avu.ref_id = u.id
     WHERE a.handle = ?`,
  );
  const buscarUsuario = db.prepare(
    `SELECT u.*, av.atualizado_em AS avatar_em
     FROM usuarios u
     LEFT JOIN avatares av ON av.tipo = 'usuario' AND av.ref_id = u.id
     WHERE u.handle = ?`,
  );

  if (primeiro === '~') {
    const assistente = buscarAssistente.get(`~${base}`);
    return assistente ? { tipo: 'assistente', perfil: assistente } : null;
  }
  if (primeiro === '@') {
    const usuario = buscarUsuario.get(`@${base}`);
    return usuario ? { tipo: 'usuario', perfil: usuario } : null;
  }
  const assistente = buscarAssistente.get(`~${base}`);
  if (assistente) return { tipo: 'assistente', perfil: assistente };
  const usuario = buscarUsuario.get(`@${base}`);
  if (usuario) return { tipo: 'usuario', perfil: usuario };
  return null;
}
