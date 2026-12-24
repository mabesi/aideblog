import { normalizarTexto } from '../lib/texto.js';
import { listarSinonimosChat } from './sinonimos.js';
import {
  ORDEM_CATEGORIAS_FAQ_AB039, SUBCATEGORIAS_FAQ_AB039,
} from '../data/faqCategoriasAb039.js';

export const PERGUNTA_FIXADA_FAQ = 'O que é o AideHandle?';

const PALAVRAS_VAZIAS_BUSCA = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos',
  'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'a', 'e', 'ou', 'mas', 'que', 'qual',
  'quais', 'quando', 'onde', 'porque', 'por', 'para', 'com', 'sem', 'sobre', 'se',
  'como', 'quanto', 'quanta', 'quantos', 'quantas', 'meu', 'minha', 'meus', 'minhas',
  'seu', 'sua', 'seus', 'suas', 'voce', 'eu', 'ele', 'ela', 'eles', 'elas', 'isso',
  'isto', 'este', 'esta', 'esse', 'essa', 'tem', 'ter', 'ser', 'estar', 'foi', 'sao',
  'sou', 'ha', 'ja', 'nao', 'sim', 'mais', 'muito', 'pouco', 'tambem', 'pelo', 'pela',
]);

const SINONIMOS_EXTRAS_BUSCA = Object.freeze({
  assistente: ['robo', 'robô', 'bot', 'chatbot'],
  gratuito: ['gratis', 'grátis', 'gratuita'],
  lojas: ['loja'],
  preco: ['valor', 'custo', 'quanto custa'],
  apagar: ['deletar', 'excluir'],
  celular: ['telefone', 'smartphone', 'app'],
  propaganda: ['anuncio', 'divulgacao'],
  whatsapp: ['zap'],
  moderacao: ['moderar'],
  salas: ['sala'],
});

function ordemCategoria(slug) {
  const indice = ORDEM_CATEGORIAS_FAQ_AB039.indexOf(String(slug || ''));
  return indice < 0 ? ORDEM_CATEGORIAS_FAQ_AB039.length : indice;
}

function ordemSubcategoria(categoriaNome, subcategoria) {
  const lista = SUBCATEGORIAS_FAQ_AB039[categoriaNome] || [];
  const indice = lista.indexOf(subcategoria);
  return indice < 0 ? 999 : indice;
}

export function montarCategoriasFaq(categorias = [], perguntas = []) {
  const ordenadas = [...categorias].sort((a, b) => {
    const diff = ordemCategoria(a.slug) - ordemCategoria(b.slug);
    if (diff !== 0) return diff;
    return String(a.nome).localeCompare(String(b.nome), 'pt-BR');
  });
  const idsConhecidos = new Set(ordenadas.map((c) => Number(c.id)));
  const resultado = ordenadas.map((categoria) => {
    const daCategoria = perguntas.filter(
      (p) => Number(p.categoria_id) === Number(categoria.id) || (!p.categoria_id && p.categoria === categoria.nome),
    );
    return montarBlocoCategoria(categoria, daCategoria);
  });
  const orfas = perguntas.filter(
    (p) => !p.categoria_id || !idsConhecidos.has(Number(p.categoria_id)),
  ).filter((p) => !resultado.some((c) => c.perguntas.some((q) => q.id === p.id)));
  if (orfas.length > 0) {
    resultado.push(
      montarBlocoCategoria(
        { id: 0, nome: 'Outras dúvidas', slug: 'outras', descricao: '', icone: '?', cor_inicio: '#2e3a4d', cor_fim: '#141a24' },
        orfas,
      ),
    );
  }
  return resultado;
}

function montarBlocoCategoria(categoria, perguntas) {
  const mapa = new Map();
  for (const pergunta of perguntas) {
    const nome = String(pergunta.subcategoria || '').trim() || 'Outras dúvidas';
    if (!mapa.has(nome)) mapa.set(nome, []);
    mapa.get(nome).push(pergunta);
  }
  const subcategorias = [...mapa.entries()]
    .sort((a, b) => {
      const diff = ordemSubcategoria(categoria.nome, a[0]) - ordemSubcategoria(categoria.nome, b[0]);
      if (diff !== 0) return diff;
      return a[0].localeCompare(b[0], 'pt-BR');
    })
    .map(([nome, lista]) => ({ nome, total: lista.length, perguntas: lista }));
  return {
    ...categoria,
    total: perguntas.length,
    perguntas,
    subcategorias,
  };
}

export function filtrarPerguntasFaq(perguntas = [], { categoriaSlug = '', subcategoria = '' } = {}) {
  const slug = String(categoriaSlug || '').trim().toLowerCase();
  const sub = normalizarTexto(subcategoria);
  return perguntas.filter((p) => {
    if (slug && String(p.categoria_slug || '').toLowerCase() !== slug) return false;
    if (sub && normalizarTexto(p.subcategoria) !== sub) return false;
    return true;
  });
}

export function selecionarMaisProcuradasFaq(perguntas = [], titulos = []) {
  const porTitulo = new Map(perguntas.map((p) => [p.pergunta, p]));
  const escolhidas = [];
  const fixada = porTitulo.get(PERGUNTA_FIXADA_FAQ);
  if (fixada) escolhidas.push(fixada);
  for (const titulo of titulos) {
    const encontrada = porTitulo.get(titulo);
    if (encontrada && !escolhidas.some((p) => p.id === encontrada.id)) escolhidas.push(encontrada);
  }
  return escolhidas;
}

function tokenizarBusca(texto) {
  return normalizarTexto(texto)
    .replace(/[^a-z0-9~@]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function tokensRelevantes(texto) {
  const todos = tokenizarBusca(texto);
  const uteis = todos.filter((t) => !PALAVRAS_VAZIAS_BUSCA.has(t));
  return uteis.length > 0 ? uteis : todos;
}

function construirMapaSinonimos(db) {
  const mapa = new Map();
  const adicionar = (chave, valor) => {
    const k = normalizarTexto(chave).replace(/[^a-z0-9~@]+/g, '');
    const v = normalizarTexto(valor).replace(/[^a-z0-9~@]+/g, '');
    if (!k || !v || k === v) return;
    if (!mapa.has(k)) mapa.set(k, new Set());
    mapa.get(k).add(v);
  };
  for (const [termo, lista] of Object.entries(SINONIMOS_EXTRAS_BUSCA)) {
    for (const sinonimo of lista) {
      for (const parte of normalizarTexto(sinonimo).split(/\s+/)) {
        adicionar(parte, termo);
        adicionar(termo, parte);
      }
    }
  }
  if (db) {
    for (const linha of listarSinonimosChat(db)) {
      adicionar(linha.sinonimo, linha.termo);
      adicionar(linha.termo, linha.sinonimo);
    }
  }
  return mapa;
}

function variantesToken(token, mapa) {
  const variantes = new Set([token]);
  const diretas = mapa.get(token);
  if (diretas) {
    for (const v of diretas) {
      variantes.add(v);
      const reversas = mapa.get(v);
      if (reversas) for (const r of reversas) variantes.add(r);
    }
  }
  return variantes;
}

function distanciaLimitada(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  if (a === b) return 0;
  let anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const atual = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      const valor = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + custo);
      atual[j] = valor;
      if (valor < menor) menor = valor;
    }
    if (menor > limite) return limite + 1;
    anterior = atual;
  }
  return anterior[b.length];
}

function pontuarToken(query, tokenDoc, mapa) {
  if (!query || !tokenDoc) return 0;
  if (query === tokenDoc) return 14;
  const variantes = variantesToken(query, mapa);
  for (const variante of variantes) {
    if (variante === tokenDoc) return 12;
    if (variante.length >= 5 && tokenDoc.startsWith(variante)) return 8;
    if (tokenDoc.length >= 5 && variante.startsWith(tokenDoc)) return 8;
  }
  const limite = query.length >= 7 ? 2 : 1;
  for (const variante of variantes) {
    if (Math.abs(variante.length - tokenDoc.length) > limite) continue;
    const dist = distanciaLimitada(variante, tokenDoc, limite);
    if (dist <= limite) return dist === 1 ? 6 : 4;
  }
  return 0;
}

export function buscarPerguntasFaq(perguntas = [], consulta = '', { db = null } = {}) {
  const texto = String(consulta ?? '').trim();
  if (!texto) return [];
  const mapa = construirMapaSinonimos(db);
  const termosQuery = tokensRelevantes(texto);
  if (termosQuery.length === 0) return [];
  const consultaNormalizada = normalizarTexto(texto);
  const avaliadas = [];
  perguntas.forEach((pergunta, indice) => {
    const perguntaNorm = normalizarTexto(pergunta.pergunta);
    const respostaNorm = normalizarTexto(pergunta.resposta);
    const tokensPergunta = tokenizarBusca(pergunta.pergunta);
    const tokensResposta = tokenizarBusca(pergunta.resposta);
    let total = 0;
    let todosEncontrados = true;
    for (const termo of termosQuery) {
      let melhor = 0;
      for (const tokenDoc of tokensPergunta) {
        const pontos = pontuarToken(termo, tokenDoc, mapa);
        if (pontos > 0) melhor = Math.max(melhor, pontos + 4);
      }
      for (const tokenDoc of tokensResposta) {
        const pontos = pontuarToken(termo, tokenDoc, mapa);
        if (pontos > 0) melhor = Math.max(melhor, pontos);
      }
      if (melhor === 0) {
        todosEncontrados = false;
        break;
      }
      total += melhor;
    }
    if (!todosEncontrados) return;
    if (perguntaNorm.includes(consultaNormalizada)) total += 40;
    else if (respostaNorm.includes(consultaNormalizada)) total += 18;
    avaliadas.push({ pergunta, total, indice });
  });
  return avaliadas
    .sort((a, b) => (b.total - a.total) || (a.indice - b.indice))
    .map((item) => item.pergunta);
}
