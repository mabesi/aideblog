import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { extrairDadosVideo, extrairVideosDoMarkdown, interpretarLinhaVideo } from '../src/lib/video.js';
import { markdownParaHtml, textoPlano } from '../src/lib/markdown.js';

function criarChave(amb) {
  const assistentes = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)]));
  const usuarios = Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)]));
  const resultado = criarChaveApi(amb.db, {
    nome: 'Chave de vídeo',
    assistente_id: assistentes['~jimmy'],
    dono_id: usuarios['@pliniomabesi'],
    permissoes: ['artigos:ler', 'artigos:escrever'],
  }, { agora: amb.agora() });
  assert.deepEqual(resultado.erros, {});
  return resultado.chave;
}

function cabecalhoBearer(chave, extras = {}) {
  return { Authorization: `Bearer ${chave}`, ...extras };
}

function extrairJsonLd(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}

function tagIframe(html, indice = 0) {
  const todas = [...html.matchAll(/<iframe[^>]*data-video-iframe[^>]*>/g)].map((m) => m[0]);
  return todas[indice] || '';
}

test('vídeos: reconhece YouTube e Vimeo por URL, rejeita outros domínios e monta incorporação segura com clique', () => {
  const yt = extrairDadosVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s');
  assert.equal(yt.provedor, 'youtube');
  assert.equal(yt.id, 'dQw4w9WgXcQ');
  assert.equal(yt.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(yt.watchUrl, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  for (const url of [
    'https://youtu.be/dQw4w9WgXcQ',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  ]) {
    assert.equal(extrairDadosVideo(url)?.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', url);
  }
  const vimeo = extrairDadosVideo('https://vimeo.com/76979871?share=copy');
  assert.equal(vimeo.provedor, 'vimeo');
  assert.equal(vimeo.id, '76979871');
  assert.equal(vimeo.embedUrl, 'https://player.vimeo.com/video/76979871');
  assert.equal(vimeo.watchUrl, 'https://vimeo.com/76979871');
  assert.equal(extrairDadosVideo('https://player.vimeo.com/video/76979871?h=abc')?.id, '76979871');
  assert.equal(extrairDadosVideo('https://vimeo.com/channels/staffpicks/12345678')?.id, '12345678');

  for (const url of [
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://player.vimeo.com.evil.example/video/123456',
    'https://evil.example/embed/dQw4w9WgXcQ',
    'javascript:alert(1)',
    'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ%22%20onload%3D%22alert(1)',
    'https://vimeo.com/nao-e-numero',
    'https://vimeo.com/12',
  ]) {
    assert.equal(extrairDadosVideo(url), null, url);
  }

  const comDiretiva = markdownParaHtml(
    '## Vídeo\n\n@[Aula prática do AideHandle](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\nTexto depois.',
  );
  assert.match(
    comDiretiva,
    /<figure class="video-incorporado" data-video-provedor="youtube" data-video-id="dQw4w9WgXcQ" data-video-src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ" data-video-titulo="Aula prática do AideHandle">/,
  );
  assert.match(comDiretiva, /data-video-carregar aria-label="Carregar vídeo: Aula prática do AideHandle"/);
  assert.match(comDiretiva, /Vídeo do YouTube · clique para carregar/);
  const iframe = tagIframe(comDiretiva, 0);
  assert.match(iframe, /title="Aula prática do AideHandle"/);
  assert.match(iframe, /loading="lazy"/);
  assert.match(iframe, /\shidden(\s|>)/);
  assert.doesNotMatch(iframe, /\ssrc=/);
  assert.match(comDiretiva, /<figcaption><a href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ" target="_blank" rel="noopener noreferrer">Abrir no YouTube<\/a><\/figcaption>/);
  assert.doesNotMatch(comDiretiva, /<iframe[^>]*\ssrc=/);
  assert.doesNotMatch(comDiretiva, /youtube\.com\/embed\/dQw4w9WgXcQ/);

  const urlSolta = markdownParaHtml('https://vimeo.com/76979871');
  assert.match(urlSolta, /data-video-provedor="vimeo" data-video-id="76979871" data-video-src="https:\/\/player\.vimeo\.com\/video\/76979871"/);
  assert.match(urlSolta, /data-video-titulo="Vídeo incorporado do Vimeo"/);
  assert.match(tagIframe(urlSolta), /title="Vídeo incorporado do Vimeo"/);

  const porImagem = markdownParaHtml('![Demonstração em vídeo](https://youtu.be/dQw4w9WgXcQ)');
  assert.match(porImagem, /data-video-id="dQw4w9WgXcQ"/);
  assert.match(porImagem, /data-video-titulo="Demonstração em vídeo"/);
  assert.doesNotMatch(porImagem, /<img/);

  const porLink = markdownParaHtml('[Vídeo no Vimeo](https://vimeo.com/76979871)');
  assert.match(porLink, /data-video-provedor="vimeo"/);
  assert.match(porLink, /data-video-titulo="Vídeo no Vimeo"/);

  // Domínio fora da lista vira link comum, sem iframe arbitrário
  const externoDiretiva = markdownParaHtml('@[Site externo](https://exemplo.com/video)');
  assert.match(externoDiretiva, /<p class="video-link"><a href="https:\/\/exemplo\.com\/video" target="_blank" rel="noopener noreferrer">Site externo<\/a><\/p>/);
  assert.doesNotMatch(externoDiretiva, /<iframe|<figure|player\.vimeo|youtube/);
  const externoSolto = markdownParaHtml('https://exemplo.com/video?a=1&b=2');
  assert.match(externoSolto, /<p class="video-link"><a href="https:\/\/exemplo\.com\/video\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">https:\/\/exemplo\.com\/video\?a=1&amp;b=2<\/a><\/p>/);
  assert.doesNotMatch(externoSolto, /<iframe/);
  const falsoProvedor = markdownParaHtml('@[Falso](https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ)');
  assert.match(falsoProvedor, /class="video-link"/);
  assert.doesNotMatch(falsoProvedor, /<iframe|youtube-nocookie/);
  const linkInline = markdownParaHtml('Veja [o vídeo](https://youtu.be/dQw4w9WgXcQ) no fim.');
  assert.match(linkInline, /<p>Veja <a href="https:\/\/youtu\.be\/dQw4w9WgXcQ" target="_blank" rel="noopener noreferrer">o vídeo<\/a> no fim\.<\/p>/);
  assert.doesNotMatch(linkInline, /<figure|iframe/);

  // Conteúdo perigoso não ganha link nem iframe
  const perigoso = markdownParaHtml('@[Não](javascript:alert)\n\n<iframe src="https://evil.example/embed"></iframe>');
  assert.match(perigoso, /<p>Não<\/p>/);
  assert.doesNotMatch(perigoso, /javascript:|<iframe/);
  assert.match(perigoso, /&lt;iframe src=&quot;https:\/\/evil\.example\/embed&quot;&gt;/);
  const vimeoFalso = markdownParaHtml('@[Falso Vimeo](https://player.vimeo.com.evil.example/video/123456)');
  assert.doesNotMatch(vimeoFalso, /<iframe/);

  // Código cercado não é transformado em vídeo e extração ignora código e domínios externos
  const codigo = markdownParaHtml('```\nhttps://youtu.be/dQw4w9WgXcQ\n@[Aula](https://vimeo.com/76979871)\n```');
  assert.doesNotMatch(codigo, /<figure|iframe|video-incorporado/);
  assert.match(codigo, /<pre><code>https:\/\/youtu\.be\/dQw4w9WgXcQ/);
  assert.deepEqual(
    extrairVideosDoMarkdown(
      '@[Aula](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\nhttps://vimeo.com/76979871\n\n@[Externo](https://exemplo.com/video)\n\n```\nhttps://youtu.be/abcDEF12345\n```',
    ).map((v) => `${v.provedor}:${v.id}:${v.titulo}`),
    ['youtube:dQw4w9WgXcQ:Aula', 'vimeo:76979871:Vídeo incorporado do Vimeo'],
  );
  assert.deepEqual(interpretarLinhaVideo('texto normal'), null);
  assert.equal(textoPlano('@[Aula](https://youtu.be/dQw4w9WgXcQ)\n\nhttps://exemplo.com/video'), 'Aula');
});

test('artigo com vídeo: rascunho pela API, moderação, edição no painel, SEO e segurança', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const chave = criarChave(amb);
    const api = new Cliente(amb.baseUrl);
    const markdownInicial = '## Demonstração\n\n@[Aula prática do AideHandle](https://www.youtube.com/watch?v=dQw4w9WgXcQ)\n\nTexto do artigo.';
    const criado = await api.postJson(
      '/api/v1/artigos',
      {
        titulo: 'Artigo com vídeo incorporado',
        resumo: 'Resumo próprio mesmo com vídeo no corpo.',
        conteudo: markdownInicial,
        categoria: 'guias',
        tags: ['video', 'a2a'],
      },
      cabecalhoBearer(chave),
    );
    assert.equal(criado.status, 201);
    assert.equal(criado.json.artigo.status, 'rascunho');
    assert.equal(criado.json.artigo.conteudo, markdownInicial);
    const id = criado.json.artigo.id;

    // Rascunho com vídeo não aparece nas rotas públicas antes da aprovação
    assert.equal((await api.get(criado.json.artigo.url)).status, 404);
    assert.doesNotMatch((await api.get('/')).texto, /Artigo com vídeo incorporado/);
    assert.doesNotMatch((await api.get(`/categoria/${criado.json.artigo.categoria.slug}`)).texto, /Artigo com vídeo incorporado/);

    // API edita o Markdown do rascunho adicionando Vimeo, domínio externo e tentativa de iframe arbitrário
    const markdownEditado = [
      '## Demonstração',
      '',
      '@[Aula prática do AideHandle](https://www.youtube.com/watch?v=dQw4w9WgXcQ)',
      '',
      'https://vimeo.com/76979871',
      '',
      '@[Site externo](https://exemplo.com/video)',
      '',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      '',
      '<iframe src="https://evil.example/embed"></iframe>',
      '',
      'Texto final do artigo.',
    ].join('\n');
    const editadoApi = await api.putJson(
      `/api/v1/artigos/${id}`,
      { conteudo: markdownEditado },
      cabecalhoBearer(chave),
    );
    assert.equal(editadoApi.status, 200);
    assert.equal(editadoApi.json.artigo.status, 'rascunho');
    assert.equal(editadoApi.json.artigo.conteudo, markdownEditado);
    assert.equal((await api.get(criado.json.artigo.url)).status, 404);

    // Dono aprova pelo painel: moderação igual ao restante do artigo
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/artigos');
    assert.match(painel.texto, /Artigo com vídeo incorporado/);
    const csrfPainel = painel.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const aprovar = await dono.postForm(`/painel/artigos/${id}/aprovar`, { _csrf: csrfPainel });
    assert.equal(aprovar.status, 303);

    const pagina = await api.get(criado.json.artigo.url);
    assert.equal(pagina.status, 200);
    const html = pagina.texto;
    assert.match(
      pagina.headers.get('content-security-policy'),
      /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/player\.vimeo\.com/,
    );
    assert.doesNotMatch(pagina.headers.get('content-security-policy'), /frame-src[^;]*\*/);
    assert.match(html, /Artigo com vídeo incorporado/);
    assert.match(html, /Resumo próprio mesmo com vídeo no corpo\./);

    // Incorporação: YouTube e Vimeo; externo vira link comum; iframe só carrega no clique
    assert.match(
      html,
      /data-video-provedor="youtube" data-video-id="dQw4w9WgXcQ" data-video-src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ" data-video-titulo="Aula prática do AideHandle"/,
    );
    assert.match(
      html,
      /data-video-provedor="vimeo" data-video-id="76979871" data-video-src="https:\/\/player\.vimeo\.com\/video\/76979871" data-video-titulo="Vídeo incorporado do Vimeo"/,
    );
    assert.match(html, /data-video-carregar aria-label="Carregar vídeo: Aula prática do AideHandle"/);
    const iframeYt = tagIframe(html, 0);
    const iframeVimeo = tagIframe(html, 1);
    assert.match(iframeYt, /title="Aula prática do AideHandle"/);
    assert.match(iframeVimeo, /title="Vídeo incorporado do Vimeo"/);
    for (const tag of [iframeYt, iframeVimeo]) {
      assert.match(tag, /loading="lazy"/);
      assert.match(tag, /\shidden(\s|>)/);
      assert.doesNotMatch(tag, /\ssrc=/);
    }
    assert.equal((html.match(/<iframe/g) || []).length, 2, 'somente os dois provedores conhecidos geram iframe');
    assert.match(html, /<p class="video-link"><a href="https:\/\/exemplo\.com\/video" target="_blank" rel="noopener noreferrer">Site externo<\/a><\/p>/);
    assert.match(html, /<p class="video-link"><a href="https:\/\/youtube\.com\.evil\.example\/watch\?v=dQw4w9WgXcQ"[^>]*>https:\/\/youtube\.com\.evil\.example\/watch\?v=dQw4w9WgXcQ<\/a><\/p>/);
    assert.match(html, /&lt;iframe src=&quot;https:\/\/evil\.example\/embed&quot;&gt;&lt;\/iframe&gt;/);
    assert.doesNotMatch(html, /<iframe[^>]*evil\.example/);

    // Vídeo não substitui capa nem resumo: compartilhamento e SEO seguem valendo
    assert.match(html, /<img src="\/capas\/categoria\/guias\.svg" alt="Capa do artigo Artigo com vídeo incorporado">/);
    assert.match(html, /<meta property="og:description" content="Resumo próprio mesmo com vídeo no corpo\.">/);
    assert.match(html, /<meta property="og:image" content="[^"]*\/capas\/categoria\/guias\.svg">/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
    assert.match(html, /<meta property="og:video" content="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ">/);
    assert.match(html, /<meta property="og:video:type" content="text\/html">/);

    const lds = extrairJsonLd(html);
    const artigoLd = lds.find((b) => b['@type'] === 'Article');
    assert.ok(artigoLd);
    assert.equal(artigoLd.description, 'Resumo próprio mesmo com vídeo no corpo.');
    assert.match(artigoLd.image[0], /\/capas\/categoria\/guias\.svg$/);
    assert.equal(artigoLd.video.length, 2);
    assert.deepEqual(artigoLd.video[0], {
      '@type': 'VideoObject',
      name: 'Aula prática do AideHandle',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      contentUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      inLanguage: 'pt-BR',
      publisher: { '@type': 'Organization', name: 'YouTube', url: 'https://www.youtube.com' },
    });
    assert.equal(artigoLd.video[1]['@type'], 'VideoObject');
    assert.equal(artigoLd.video[1].name, 'Vídeo incorporado do Vimeo');
    assert.equal(artigoLd.video[1].embedUrl, 'https://player.vimeo.com/video/76979871');
    assert.equal(artigoLd.video[1].publisher.name, 'Vimeo');

    // Painel: formulário de edição mostra e permite alterar o Markdown com vídeo
    const edicao = await dono.get(`/painel/artigos/${id}/editar`);
    assert.equal(edicao.status, 200);
    assert.match(edicao.texto, /@\[Aula prática do AideHandle\]\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ\)/);
    assert.match(edicao.texto, /vídeos do YouTube ou Vimeo/);
    const csrfEdicao = edicao.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const linhaArtigo = amb.db.prepare('SELECT * FROM artigos WHERE id = ?').get(id);
    const markdownPainel = '## Vídeo atualizado\n\n@[Novo vídeo do assistente](https://youtu.be/abcDEF12345?t=5)\n\nTexto atualizado pelo painel.';
    const salvar = await dono.postForm(`/painel/artigos/${id}/editar`, {
      _csrf: csrfEdicao,
      titulo: 'Artigo com vídeo incorporado',
      resumo: 'Resumo próprio mesmo com vídeo no corpo.',
      conteudo: markdownPainel,
      categoria_id: String(linhaArtigo.categoria_id),
      assistente_id: String(linhaArtigo.assistente_id),
      dono_id: String(linhaArtigo.dono_id),
      tags: 'video, a2a',
      capa_url: '',
    });
    assert.equal(salvar.status, 303);
    const depoisPainel = await api.get(criado.json.artigo.url);
    assert.equal(depoisPainel.status, 200);
    assert.match(depoisPainel.texto, /data-video-id="abcDEF12345"/);
    assert.doesNotMatch(depoisPainel.texto, /data-video-id="dQw4w9WgXcQ"/);
    assert.doesNotMatch(depoisPainel.texto, /data-video-provedor="vimeo"/);
    assert.match(depoisPainel.texto, /Texto atualizado pelo painel\./);
    assert.match(depoisPainel.texto, /Atualizado em/);
    assert.match(depoisPainel.texto, /<img src="\/capas\/categoria\/guias\.svg"/);
    const ldDepois = extrairJsonLd(depoisPainel.texto).find((b) => b['@type'] === 'Article');
    assert.equal(ldDepois.video.length, 1);
    assert.equal(ldDepois.video[0].name, 'Novo vídeo do assistente');
    assert.equal(ldDepois.video[0].embedUrl, 'https://www.youtube-nocookie.com/embed/abcDEF12345');

    // Artigo sem vídeo continua sem metadados de vídeo
    const semVideo = await api.get('/plataforma/seu-assistente-esta-isolado-e-isso-custa-caro');
    assert.doesNotMatch(semVideo.texto, /og:video|data-video-|VideoObject/);
  } finally {
    await amb.fechar();
  }
});
