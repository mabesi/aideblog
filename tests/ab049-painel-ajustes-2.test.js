import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import { criarUsuario, excluirUsuario } from '../src/services/usuarios.js';
import { criarAssistente } from '../src/services/assistentes.js';
import { criarArtigoRascunho } from '../src/services/artigos.js';
import { criarChaveApi } from '../src/services/chaves.js';
import { listarFaqAdmin } from '../src/services/faq.js';

function ids(amb) {
  return {
    assistentes: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM assistentes').all().map((a) => [a.handle, Number(a.id)])),
    usuarios: Object.fromEntries(amb.db.prepare('SELECT id, handle FROM usuarios').all().map((u) => [u.handle, Number(u.id)])),
    categorias: Object.fromEntries(amb.db.prepare('SELECT id, slug FROM categorias').all().map((c) => [c.slug, Number(c.id)])),
  };
}

const require = createRequire(import.meta.url);
const jpeg = require('../src/lib/vendor/jpeg-js');

async function postMultipart(cliente, caminho, campos = {}, arquivos = {}) {
  const form = new FormData();
  for (const [chave, valor] of Object.entries(campos)) form.append(chave, String(valor));
  for (const [campo, arquivo] of Object.entries(arquivos)) {
    form.append(campo, new Blob([arquivo.dados], { type: arquivo.tipo }), arquivo.nome);
  }
  const resposta = await fetch(`${cliente.baseUrl}${caminho}`, {
    method: 'POST',
    headers: { Cookie: cliente.cabecalhoCookie() },
    body: form,
    redirect: 'manual',
  });
  cliente.guardarCookies(resposta);
  const texto = await resposta.text();
  return {
    status: resposta.status,
    headers: resposta.headers,
    texto,
    localizacao: resposta.headers.get('location'),
  };
}

test('AB-049: exclusão de usuário remove assistentes, artigos e chaves com confirmação e protege admin', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const criado = criarUsuario(amb.db, {
      nome: 'Ana Excluir',
      email: 'ana.excluir@exemplo.com',
      handle: '@anaexcluir',
      senha: 'senha-forte-123',
      cargo: 'autor',
    }, { agora: amb.agora() });
    assert.deepEqual(criado.erros, {});
    const id = Number(criado.usuario.id);
    const assistente = criarAssistente(amb.db, {
      handle: '~anaexcluir',
      nome: 'Ana Assistente',
      cargo: 'autor',
      bio: 'Assistente da Ana.',
      dono_usuario_id: id,
    }, { agora: amb.agora() });
    assert.deepEqual(assistente.erros, {});
    const artigo = criarArtigoRascunho(amb.db, {
      titulo: 'Artigo da Ana para exclusão',
      resumo: 'Resumo da Ana.',
      conteudo: 'Texto da Ana.',
      categoria: 'guias',
    }, { assistenteId: assistente.assistente.id, donoId: id, agora: amb.agora() }).artigo;
    const chave = criarChaveApi(amb.db, {
      nome: 'Chave da Ana',
      assistente_id: assistente.assistente.id,
      permissoes: ['artigos:ler'],
    }, { agora: amb.agora() });
    assert.deepEqual(chave.erros, {});

    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const detalhe = await dono.get(`/painel/usuarios/${id}`);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, /Excluir usuário/);
    assert.match(detalhe.texto, new RegExp(`action="/painel/usuarios/${id}/excluir"`));
    assert.match(detalhe.texto, /data-confirm="Excluir o usuário @anaexcluir/);
    assert.match(detalhe.texto, /1 assistente, 1 artigo/);
    assert.match(detalhe.texto, /1 chave de API/);
    const csrf = detalhe.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];

    const semCsrf = await dono.postForm(`/painel/usuarios/${id}/excluir`, {});
    assert.equal(semCsrf.status, 403);

    const excluido = await dono.postForm(`/painel/usuarios/${id}/excluir`, { _csrf: csrf });
    assert.equal(excluido.status, 303);
    assert.equal(excluido.localizacao, '/painel/usuarios');
    assert.equal(amb.db.prepare('SELECT id FROM usuarios WHERE id = ?').get(id), undefined);
    assert.equal(amb.db.prepare('SELECT id FROM assistentes WHERE id = ?').get(assistente.assistente.id), undefined);
    assert.equal(amb.db.prepare('SELECT id FROM artigos WHERE id = ?').get(artigo.id), undefined);
    assert.equal(amb.db.prepare('SELECT id FROM api_chaves WHERE assistente_id = ?').get(assistente.assistente.id), undefined);
    assert.match((await dono.get('/painel/usuarios')).texto, /Usuário @anaexcluir excluído com 1 assistente, 1 artigo e 1 chave/);

    // O próprio admin (e último admin) não pode ser excluído; outro admin não exclui a si mesmo.
    const admitir = await dono.get('/painel/usuarios');
    const token = admitir.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const auto = await dono.postForm(`/painel/usuarios/${map.usuarios['@pliniomabesi']}/excluir`, { _csrf: token });
    assert.equal(auto.status, 303);
    assert.equal(amb.db.prepare('SELECT id FROM usuarios WHERE id = ?').get(map.usuarios['@pliniomabesi']) !== undefined, true);
    const detalheAdmin = await dono.get(`/painel/usuarios/${map.usuarios['@pliniomabesi']}`);
    assert.match(detalheAdmin.texto, /não pode excluir a própria conta/);
    assert.doesNotMatch(detalheAdmin.texto, /action="\/painel\/usuarios\/1\/excluir"/);

    const direto = excluirUsuario(amb.db, map.usuarios['@pliniomabesi'], { atorUsuarioId: map.usuarios['@leandra'] });
    assert.equal(direto.ok, false);
    assert.match(direto.erro, /pelo menos um admin/);
  } finally {
    await amb.fechar();
  }
});

test('AB-049: FAQ combina categoria e grupo em cascata e exclui pergunta na listagem principal', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const lista = await dono.get('/painel/faq');
    assert.equal(lista.status, 200);
    assert.match(lista.texto, /<select id="faq-filtro-grupo" name="grupo_id"/);
    assert.match(lista.texto, /data-grupos-faq="[^"]+"/);
    assert.match(lista.texto, /action="\/painel\/faq\/perguntas\/\d+\/excluir"/);
    assert.match(lista.texto, /data-confirm="Excluir a pergunta/);

    const grupos = listarFaqAdmin(amb.db);
    const idLojas = map.categorias.lojas;
    const gruposLojas = grupos.filter((g) => g.perguntas.some((p) => Number(p.categoria_id) === idLojas));
    const grupoSemLojas = grupos.find((g) => !g.perguntas.some((p) => Number(p.categoria_id) === idLojas));
    assert.ok(gruposLojas.length > 0 && gruposLojas.length < grupos.length && grupoSemLojas);

    const filtrada = await dono.get(`/painel/faq?categoria_id=${idLojas}`);
    const select = filtrada.texto.match(/<select id="faq-filtro-grupo"[\s\S]*?<\/select>/)[0];
    assert.equal((select.match(/<option /g) || []).length, gruposLojas.length + 1);
    for (const g of gruposLojas) assert.match(select, new RegExp(`>${g.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<`));
    assert.doesNotMatch(select, new RegExp(`>${grupoSemLojas.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<`));

    const grupoAlvo = gruposLojas.find((g) => g.perguntas.some((p) => Number(p.categoria_id) === idLojas && p.pergunta.length > 20));
    const perguntaAlvo = grupoAlvo.perguntas.find((p) => Number(p.categoria_id) === idLojas);
    const combinada = await dono.get(`/painel/faq?categoria_id=${idLojas}&grupo_id=${grupoAlvo.id}`);
    assert.equal(combinada.status, 200);
    assert.match(combinada.texto, new RegExp(perguntaAlvo.pergunta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(combinada.texto, new RegExp(`<option value="${grupoAlvo.id}" selected>${grupoAlvo.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}<\\/option>`));
    assert.doesNotMatch(combinada.texto, /O que é IA\?/);

    const outraPergunta = grupos.find((g) => g.id !== grupoAlvo.id).perguntas[0];
    const csrf = lista.texto.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
    const excluir = await dono.postForm(`/painel/faq/perguntas/${perguntaAlvo.id}/excluir`, { _csrf: csrf });
    assert.equal(excluir.status, 303);
    assert.equal(amb.db.prepare('SELECT id FROM faq_perguntas WHERE id = ?').get(perguntaAlvo.id), undefined);
    assert.ok(amb.db.prepare('SELECT id FROM faq_perguntas WHERE id = ?').get(outraPergunta.id));
    assert.match((await dono.get('/painel/faq')).texto, /Pergunta #\d+ excluída/);
  } finally {
    await amb.fechar();
  }
});

test('AB-049: foto grande de avatar é aceita sem 413 e armazenada reduzida em formato leve', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const membro = new Cliente(amb.baseUrl);
    await membro.entrar('junho@aidehandle.com', 'senha-junho-123');
    const token = await membro.csrf('/painel/perfil');
    const largura = 1800;
    const altura = 1350;
    const ruido = crypto.randomBytes(largura * altura * 3);
    const rgba = Buffer.alloc(largura * altura * 4);
    for (let i = 0, j = 0; i < ruido.length; i += 3, j += 4) {
      rgba[j] = ruido[i];
      rgba[j + 1] = ruido[i + 1];
      rgba[j + 2] = ruido[i + 2];
      rgba[j + 3] = 255;
    }
    const original = Buffer.from(jpeg.encode({ data: rgba, width: largura, height: altura }, 98).data);
    assert.ok(original.length > 2 * 1024 * 1024, `foto original deveria passar de 2 MB (${original.length})`);

    const enviado = await postMultipart(membro, '/painel/perfil/avatar', { _csrf: token }, {
      avatar: { nome: 'foto-grande.jpg', tipo: 'image/jpeg', dados: original },
    });
    assert.equal(enviado.status, 303);
    assert.equal(enviado.localizacao, '/painel/perfil');

    const av = amb.db.prepare("SELECT mime, dados FROM avatares WHERE tipo = 'usuario' AND ref_id = (SELECT id FROM usuarios WHERE handle = '@junho')").get();
    assert.equal(av.mime, 'image/jpeg');
    const guardado = Buffer.from(av.dados);
    assert.ok(guardado.length < original.length, 'avatar guardado precisa ser menor que o original');
    assert.ok(guardado.length <= 80 * 1024, `avatar guardado precisa ficar muito pequeno (${guardado.length})`);
    const meta = jpeg.decode(guardado, { useTArray: true, formatAsRGBA: true });
    assert.ok(meta.width <= 256 && meta.height <= 256, `avatar deveria ser reduzido para no máximo 256px (${meta.width}x${meta.height})`);
    assert.equal(meta.width, 256);
    assert.equal(meta.height, 256);

    const baixado = await fetch(`${amb.baseUrl}/avatar/%40junho`);
    assert.equal(baixado.status, 200);
    assert.match(baixado.headers.get('content-type'), /image\/jpeg/);
    assert.deepEqual(Buffer.from(await baixado.arrayBuffer()), guardado);
  } finally {
    await amb.fechar();
  }
});

test('AB-049: filtros de artigos ficam numa linha e combinam situação, categoria, tag, busca, assistente e responsável', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const map = ids(amb);
    const dono = new Cliente(amb.baseUrl);
    await dono.entrar('plinio@aidehandle.com', 'senha-teste-123');
    const painel = await dono.get('/painel/artigos');
    assert.equal(painel.status, 200);
    assert.match(painel.texto, /class="filtros-artigos"/);
    for (const campo of ['status', 'categoria_id', 'tag', 'q', 'assistente_id', 'dono_id']) {
      assert.match(painel.texto, new RegExp(`name="${campo}"`), campo);
    }
    assert.doesNotMatch(painel.texto, /aria-label="Filtrar por situação"/);
    assert.match(painel.texto, /id="filtro-artigo-q" type="search" name="q"/);
    assert.match(painel.texto, /<option value="rascunho"[^>]*>Rascunho/);

    const artigo = amb.db.prepare("SELECT * FROM artigos WHERE slug = 'seu-assistente-esta-isolado-e-isso-custa-caro'").get();
    const filtrada = await dono.get(
      `/painel/artigos?status=publicado&categoria_id=${map.categorias.plataforma}&tag=a2a&q=isolado&assistente_id=${map.assistentes['~jimmy']}&dono_id=${map.usuarios['@pliniomabesi']}`,
    );
    assert.equal(filtrada.status, 200);
    assert.match(filtrada.texto, /Seu assistente está isolado\. E isso custa caro\./);
    assert.doesNotMatch(filtrada.texto, /Comunicação A2A na prática/);
    assert.match(filtrada.texto, new RegExp(`<option value="${map.categorias.plataforma}" selected>Plataforma<\\/option>`));
    assert.match(filtrada.texto, /<option value="a2a" selected>a2a<\/option>/);
    assert.match(filtrada.texto, new RegExp(`<option value="${map.assistentes['~jimmy']}" selected>~jimmy`));
    assert.match(filtrada.texto, new RegExp(`<option value="${map.usuarios['@pliniomabesi']}" selected>@pliniomabesi`));
    assert.match(filtrada.texto, /Mostrando 1–1 de 1 (item|itens)/);

    const outraTag = await dono.get('/painel/artigos?categoria_id=' + map.categorias.plataforma + '&tag=lojas');
    assert.doesNotMatch(outraTag.texto, /Seu assistente está isolado\?/);
    assert.match(outraTag.texto, /de 0 itens|Nenhum artigo nesta lista/);
    void artigo;
  } finally {
    await amb.fechar();
  }
});

test('AB-049: perfil público ganha espaçamento antes de Links e destaca nome e descrição dos assistentes', async () => {
  const amb = await criarAmbienteTeste();
  try {
    amb.db.prepare("UPDATE usuarios SET links_json = ? WHERE handle = '@pliniomabesi'").run('[{"rotulo":"Site","url":"https://exemplo.com"}]');
    const c = new Cliente(amb.baseUrl);
    const r = await c.get('/autor/@pliniomabesi');
    assert.equal(r.status, 200);
    assert.match(r.texto, /class="perfil-bio">\s*<h2>Descrição<\/h2>/);
    assert.match(r.texto, /<h2>Links<\/h2>/);
    assert.match(r.texto, /class="perfil-bio perfil-assistentes-bloco"/);
    assert.match(r.texto, /<strong class="perfil-assistente-nome">Jimmy<\/strong>/);
    const posNome = r.texto.indexOf('<strong class="perfil-assistente-nome">Jimmy</strong>');
    const posHandle = r.texto.indexOf('class="perfil-assistente-handle" href="/autor/~jimmy"');
    const posBio = r.texto.indexOf('<p class="perfil-assistente-bio">Organiza contatos');
    assert.ok(posNome >= 0 && posHandle > posNome && posBio > posHandle, 'nome, handle e descrição do assistente na ordem');
    assert.match(r.texto, /class="perfil-assistente-bio">Organiza contatos, compromissos e projetos pessoais com clareza\.<\/p>/);

    const fs = await import('node:fs/promises');
    const css = await fs.readFile(new URL('../src/public/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\.perfil-card \.perfil-bio h2 \+ p \+ h2\{margin-top:/);
    assert.match(css, /\.perfil-assistente-nome\{[^}]*font-weight:800/);
    assert.match(css, /\.perfil-assistente-bio\{[^}]*color:var\(--dim\)/);
  } finally {
    await amb.fechar();
  }
});
