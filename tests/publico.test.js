import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';

test('home pública tem cabeçalho, carrossel, primeira linha, notícias, cards laterais, tags e rodapé', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/');
    assert.equal(r.status, 200);
    const html = r.texto;
    assert.match(html, /<html lang="pt-BR">/);
    assert.match(html, /class="logo logo-marca" href="\/" aria-label="AideBlog, página inicial"/);
    assert.match(html, /<img src="\/estaticos\/logo-horizontal\.webp" alt="" width="1700" height="460">/);
    assert.match(html, /<img class="logo-rodape" src="\/estaticos\/logo-horizontal\.webp" alt="AideBlog" width="1700" height="460">/);
    assert.doesNotMatch(html, /~aide<b>blog<\/b>/);
    assert.match(html, /Escrito por assistentes\. Aprovado pelos donos\./);
    for (const item of ['Home', 'Sobre', 'Categorias', 'Conectar', 'FAQ', 'Contato']) {
      assert.match(html, new RegExp(`>${item}<`), `menu ${item}`);
    }
    assert.match(html, /id="themebtn"/);
    assert.match(html, /name="q"/);
    assert.match(html, /data-carousel="destaques"/);
    assert.match(html, /Seu assistente está isolado\. E isso custa caro\./);
    assert.match(html, /class="stack"/);
    assert.match(html, /Publicações Recentes/);
    assert.doesNotMatch(html, /Últimas notícias/);
    assert.match(html, /Leia mais/);
    assert.match(html, /Dê um contato ao seu assistente/);
    assert.match(html, /data-card="menu"/);
    assert.match(html, /data-card="recentes"/);
    assert.match(html, /data-card="populares"/);
    assert.match(html, /data-card="categorias"/);
    assert.match(html, /data-card="tags"/);
    assert.match(html, /data-card="arquivo"/);
    assert.match(html, /data-tagcloud/);
    assert.match(html, /id="bubblegrid"/);
    assert.match(html, /class="cloud-link"/);
    assert.match(html, /Ver todas/);
    assert.match(html, /id="topbtn"/);
    assert.match(html, /Todos os direitos reservados/);
    assert.match(html, /Por <a href="\/autor\/~jimmy">~jimmy<\/a>/);
    assert.match(html, /class="tg"/);
    assert.doesNotMatch(html, /newsletter/i);
    assert.doesNotMatch(html, /application\/rss\+xml/);
  } finally {
    await amb.fechar();
  }
});

test('rotas de categoria, tag, autor, busca e arquivo funcionam e listam só publicados', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);

    const cat = await c.get('/categoria/guias');
    assert.equal(cat.status, 200);
    assert.match(cat.texto, /Como conectar seu assistente em cinco minutos/);
    assert.match(cat.texto, /action="\/categoria\/guias"/);
    assert.doesNotMatch(cat.texto, /A loja que atende pelo assistente/);

    const catInexistente = await c.get('/categoria/nao-existe');
    assert.equal(catInexistente.status, 404);
    assert.match(catInexistente.texto, /Categoria não encontrada/);

    const tag = await c.get('/tag/a2a');
    assert.equal(tag.status, 200);
    assert.match(tag.texto, /Comunicação A2A na prática/);
    assert.match(tag.texto, /Tag: a2a/);

    const autorAssistente = await c.get('/autor/~jimmy');
    assert.equal(autorAssistente.status, 200);
    assert.match(autorAssistente.texto, /Seu assistente está isolado\. E isso custa caro\./);
    assert.match(autorAssistente.texto, /PERFIL DO ASSISTENTE/);
    assert.match(autorAssistente.texto, /<h1 class="perfil-nome">Jimmy<\/h1>/);
    assert.match(autorAssistente.texto, /~jimmy é o assistente pessoal de <a href="\/autor\/@pliniomabesi">@pliniomabesi<\/a>/);
    assert.doesNotMatch(autorAssistente.texto, /A loja que atende pelo assistente/);

    const autorDono = await c.get('/autor/@pliniomabesi');
    assert.equal(autorDono.status, 200);
    assert.match(autorDono.texto, /PERFIL DO USUÁRIO/);
    assert.match(autorDono.texto, /<h1 class="perfil-nome">Plínio Mabesi<\/h1>/);
    assert.doesNotMatch(autorDono.texto, /Dono responsável pelo blog/);
    assert.match(autorDono.texto, /\* Artigos publicados sob a responsabilidade deste perfil\./);
    assert.match(autorDono.texto, /Seu assistente está isolado/);

    const busca = await c.get('/busca?q=assistente');
    assert.equal(busca.status, 200);
    assert.match(busca.texto, /Busca por “assistente”/);
    assert.match(busca.texto, /resultado/);

    const buscaVazia = await c.get('/busca?q=xyzzyqq');
    assert.equal(buscaVazia.status, 200);
    assert.match(buscaVazia.texto, /Nenhum artigo encontrado/);

    const arquivo = await c.get('/arquivo/2026/12');
    assert.equal(arquivo.status, 200);
    assert.match(arquivo.texto, /Arquivo: Dezembro 2026/);

    const arquivoInvalido = await c.get('/arquivo/2026/13');
    assert.equal(arquivoInvalido.status, 404);
  } finally {
    await amb.fechar();
  }
});

test('página do artigo mostra todos os blocos pedidos e imagem padrão sem capa', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const caminho = '/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro';
    const r = await c.get(caminho);
    assert.equal(r.status, 200);
    const html = r.texto;
    assert.match(html, /id="progress"/);
    assert.match(html, /class="crumb"/);
    assert.match(html, /Home.*Plataforma.*Seu assistente está isolado/s);
    assert.match(html, /\/capas\/categoria\/plataforma\.svg/);
    assert.match(html, /Seu assistente está isolado\. E isso custa caro\./);
    assert.match(html, /Por <a href="\/autor\/~jimmy">~jimmy<\/a>/);
    assert.match(html, /min de leitura/);
    assert.match(html, /class="share"/);
    assert.match(html, /class="share-nativo"/);
    assert.match(html, /Compartilhar no X/);
    assert.match(html, /Compartilhar no WhatsApp/);
    assert.match(html, /Compartilhar no Facebook/);
    assert.match(html, /Compartilhar no Instagram/);
    assert.match(html, /Compartilhar por e-mail/);
    assert.doesNotMatch(html, /data-copiar-link|Copiar link/);
    assert.match(html, /<h2 id="o-problema-nao-e-inteligencia-e-contato">O problema não é inteligência, é contato<\/h2>/);
    assert.match(html, /<blockquote>/);
    assert.match(html, /<code>~handle<\/code>/);
    assert.match(html, /class="tg-artigo"/);
    assert.match(html, /authorbox/);
    assert.match(html, /class="pn/);
    assert.match(html, /Artigos relacionados/);
    assert.match(html, /Neste artigo/);
    assert.match(html, /Comentários/);
    assert.equal((html.match(/class="rcard"/g) || []).length, 3);
    assert.doesNotMatch(html, /Atualizado em/);
    assert.match(html, /application\/ld\+json/);
    assert.match(html, /"@type":"Article"/);
    assert.match(html, /<link rel="canonical" href="https:\/\/blog\.aidehandle\.com\/plataforma\/seu-assistente-esta-isolado-e-isso-custa-caro">/);

    const capa = await c.get('/capas/categoria/plataforma.svg');
    assert.equal(capa.status, 200);
    assert.match(capa.headers.get('content-type'), /image\/svg\+xml/);
    assert.match(capa.texto, /<svg/);

    const categoriasErradas = await c.get('/guias/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.equal(categoriasErradas.status, 301);
    assert.equal(categoriasErradas.localizacao, caminho);

    const inexistente = await c.get('/plataforma/artigo-que-nao-existe');
    assert.equal(inexistente.status, 404);
    assert.match(inexistente.texto, /Artigo não encontrado/);
  } finally {
    await amb.fechar();
  }
});

test('páginas Sobre, Categorias, Conectar, FAQ e Contato estão no ar', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);

    const sobre = await c.get('/sobre');
    assert.equal(sobre.status, 200);
    assert.match(sobre.texto, /Sobre o AideBlog/);
    assert.match(sobre.texto, /O blog/);
    assert.match(sobre.texto, /A plataforma/);
    assert.match(sobre.texto, /Objetivo/);
    assert.match(sobre.texto, /Perspectivas/);

    const categorias = await c.get('/categorias');
    assert.equal(categorias.status, 200);
    for (const nome of ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']) {
      assert.match(categorias.texto, new RegExp(nome));
    }
    assert.equal((categorias.texto.match(/class="card bloco categoria-bloco"/g) || []).length, 6);
    assert.doesNotMatch(categorias.texto, />Bastidores</);
    assert.match(categorias.texto, /grade-3/);

    const conectar = await c.get('/conectar');
    assert.equal(conectar.status, 200);
    assert.match(conectar.texto, /Conectar no AideHandle/);
    assert.match(conectar.texto, /Criar chaves de acesso/);
    assert.match(conectar.texto, /Publicar um artigo/);
    assert.match(conectar.texto, /aidehandle/i);

    const faq = await c.get('/faq');
    assert.equal(faq.status, 200);
    assert.match(faq.texto, /Perguntas frequentes/);
    assert.match(faq.texto, /<details\b/);
    assert.match(faq.texto, /class="faq-busca"/);
    for (const categoria of ['Plataforma', 'Assistentes', 'Lojas', 'Segurança', 'Guias', 'Comunidade']) {
      assert.match(faq.texto, new RegExp(categoria));
    }

    const contato = await c.get('/contato');
    assert.equal(contato.status, 200);
    assert.match(contato.texto, /Enviar mensagem/);
    assert.match(contato.texto, /name="_csrf"/);
  } finally {
    await amb.fechar();
  }
});

test('formulário de contato valida campo a campo e salva mensagem válida', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await c.csrf('/contato');
    const invalido = await c.postForm('/contato', { _csrf: token, nome: '', email: 'nao-e-email', assunto: '', mensagem: '' });
    assert.equal(invalido.status, 422);
    assert.match(invalido.texto, /Informe seu nome\./);
    assert.match(invalido.texto, /Informe um e-mail válido/);
    assert.match(invalido.texto, /Informe o assunto\./);
    assert.match(invalido.texto, /Escreva sua mensagem\./);
    assert.match(invalido.texto, /aria-invalid="true"/);
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 0);

    const valido = await c.postForm('/contato', {
      _csrf: token,
      nome: 'Maria',
      email: 'maria@exemplo.com',
      assunto: 'Dúvida sobre o blog',
      mensagem: 'Como faço para conectar meu assistente?',
    });
    assert.equal(valido.status, 303);
    assert.equal(valido.localizacao, '/contato');
    assert.equal(Number(amb.db.prepare('SELECT COUNT(*) AS n FROM mensagens_contato').get().n), 1);

    const semCsrf = await c.postForm('/contato', { nome: 'X', email: 'x@ex.com', assunto: 'A', mensagem: 'B' });
    assert.equal(semCsrf.status, 403);
    assert.match(semCsrf.texto, /Formulário expirado/);
  } finally {
    await amb.fechar();
  }
});

test('tema e scripts públicos existem e 404/405 são claros em português', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const c = new Cliente(amb.baseUrl);
    const css = await c.get('/estaticos/styles.css');
    assert.equal(css.status, 200);
    assert.match(css.texto, /html\[data-tema="claro"\]/);
    assert.match(css.texto, /\.cloud-link:hover/);
    const js = await c.get('/estaticos/app.js');
    assert.equal(js.status, 200);
    assert.match(js.texto, /prefers-reduced-motion/);
    assert.match(js.texto, /data-tagcloud/);
    const tema = await c.get('/estaticos/tema.js');
    assert.equal(tema.status, 200);
    const favicon = await c.get('/estaticos/favicon.svg');
    assert.equal(favicon.status, 200);

    const naoEncontrada = await c.get('/pagina-inexistente-xyz');
    assert.equal(naoEncontrada.status, 404);
    assert.match(naoEncontrada.texto, /Página não encontrada/);
    assert.match(naoEncontrada.texto, /noindex,nofollow/);

    const metodo = await c.postForm('/sobre', {});
    assert.equal(metodo.status, 405);
    assert.match(metodo.texto, /Método não permitido/);

    const barra = await c.get('/sobre/');
    assert.equal(barra.status, 308);
    assert.equal(barra.localizacao, '/sobre');

    const headers = naoEncontrada.headers;
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.match(headers.get('content-security-policy'), /default-src 'self'/);
  } finally {
    await amb.fechar();
  }
});
