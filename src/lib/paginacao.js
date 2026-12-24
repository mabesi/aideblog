export const POR_PAGINA_CMS = 10;

export function paginar(itens, { pagina = 1, porPagina = POR_PAGINA_CMS, base = '', params = {} } = {}) {
  const lista = Array.isArray(itens) ? itens : [];
  const total = lista.length;
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const numeroBruto = Number.parseInt(String(pagina ?? '1'), 10);
  const paginaAtual = Math.min(Math.max(1, Number.isFinite(numeroBruto) ? numeroBruto : 1), totalPaginas);
  const inicio = (paginaAtual - 1) * porPagina;
  const fatia = lista.slice(inicio, inicio + porPagina);
  const href = (numero) => {
    const busca = new URLSearchParams();
    for (const [chave, valor] of Object.entries(params || {})) {
      if (valor === undefined || valor === null || valor === '') continue;
      if (chave === 'pagina') continue;
      busca.set(chave, String(valor));
    }
    if (numero > 1) busca.set('pagina', String(numero));
    const query = busca.toString();
    return `${base || ''}${query ? `?${query}` : ''}`;
  };
  return {
    itens: fatia,
    pagina: paginaAtual,
    porPagina,
    total,
    totalPaginas,
    inicio: total ? inicio + 1 : 0,
    fim: total ? Math.min(inicio + porPagina, total) : 0,
    anterior: paginaAtual > 1 ? href(paginaAtual - 1) : null,
    proxima: paginaAtual < totalPaginas ? href(paginaAtual + 1) : null,
    paginas: Array.from({ length: totalPaginas }, (_, indice) => {
      const numero = indice + 1;
      return { numero, atual: numero === paginaAtual, href: href(numero) };
    }),
  };
}
