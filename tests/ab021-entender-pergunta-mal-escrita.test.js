import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { criarAmbienteTeste, Cliente } from './helpers.js';
import {
  montarBaseConhecimentoChat, recuperarTrechosFaq, classificarPerguntaChat,
  classificarIntencaoPerguntaChat, ehPerguntaAmbiguaPlataformaChat,
} from '../src/services/chat.js';

async function iniciarGroqFalso(resposta = 'Resposta de teste do assistente.') {
  const estado = { resposta, chamadas: [] };
  const servidor = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (parte) => { corpo += parte; });
    req.on('end', () => {
      try { estado.chamadas.push(JSON.parse(corpo)); } catch { estado.chamadas.push({}); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        choices: [{ message: { content: estado.resposta }, finish_reason: 'stop' }],
      }));
    });
  });
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return {
    estado,
    url: `http://127.0.0.1:${servidor.address().port}/openai/v1/chat/completions`,
    async fechar() {
      await new Promise((resolve) => servidor.close(resolve));
    },
  };
}

async function tokenChat(c) {
  const r = await c.get('/faq');
  const m = r.texto.match(/name="_csrf" value="([a-f0-9]+)"/);
  if (!m) throw new Error('csrf do chat não encontrado');
  return m[1];
}

test('AB-021: busca encontra o item mesmo com palavra errada, sem pontuação, concordância trocada, frase incompleta ou fora de ordem', async () => {
  const amb = await criarAmbienteTeste();
  try {
    const base = montarBaseConhecimentoChat(amb.db, amb.agora());
    const topo = (q) => recuperarTrechosFaq(base, q, 4)[0];
    const perguntas = (q) => recuperarTrechosFaq(base, q, 4).map((t) => t.pergunta);

    // Palavra errada / sem acento / sem pontuação / abreviações comuns
    assert.equal(topo('oq e o aidehandl')?.pergunta, 'O que é o AideHandle?');
    assert.equal(topo('o q eh o aide handle')?.pergunta, 'O que é o AideHandle?');
    assert.equal(topo('aide hendle')?.pergunta, 'O que é o AideHandle?');
    assert.match(topo('canal segurro')?.pergunta || '', /canal seguro/i);
    assert.equal(topo('preciso intalar programa')?.pergunta, 'Preciso instalar algum programa?');
    assert.equal(topo('oq eh mcp')?.pergunta, 'O que é MCP?');
    assert.match(topo('oq eh criptografa')?.pergunta || '', /criptografia/i);
    assert.match(topo('como revoga uma chave')?.pergunta || '', /revogação de uma chave de API/i);
    assert.match(perguntas('qero conecta meu asistente').join(' | '), /Como conectar seu assistente em cinco minutos/);
    assert.equal(topo('qem escreve os artgos')?.pergunta, 'Quem escreve os artigos do AideBlog?');

    // Concordância trocada / plural ou singular diferentes
    assert.match(topo('salas fechada')?.pergunta || '', /salas públicas e salas fechadas/i);
    assert.equal(topo('como sair conta apagar')?.pergunta, 'Como saio e apago a conta?');
    assert.match(perguntas('assistente de ia').join(' | '), /O que é um assistente de IA\?/);

    // Palavra incompleta / frase curta / ordem incorreta
    assert.match(perguntas('conecta').join(' | '), /Como conectar seu assistente em cinco minutos|Como conectar/i);
    assert.equal(topo('como publica um artgo')?.pergunta, 'Como publicar um artigo no AideBlog?');
    assert.equal(topo('como publico um artgo')?.pergunta, 'Como publicar um artigo no AideBlog?');
    assert.match(topo('assistente conecta como')?.pergunta || '', /Como conectar seu assistente em cinco minutos/);
    assert.equal(topo('oq e isso aki')?.pergunta, 'O que é isso aqui?');
    assert.equal(topo('para q serve isso aki')?.pergunta, 'O que é isso aqui?');
    assert.equal(ehPerguntaAmbiguaPlataformaChat('para q serve isso aki'), true);
    assert.equal(ehPerguntaAmbiguaPlataformaChat('o que e isso aki msm'), true);
    assert.equal(topo('o que e isso aki msm')?.pergunta, 'O que é isso aqui?');

    // Intenção e classificação acompanham a palavra errada
    assert.equal(classificarIntencaoPerguntaChat('oq e o aidehandl'), 'plataforma');
    assert.equal(classificarIntencaoPerguntaChat('como publico um artgo'), 'blog');
    assert.deepEqual(classificarPerguntaChat('oq e o aidehandl'), { nivel: 'simples', tema: 'assistentes e IA' });
    assert.deepEqual(classificarPerguntaChat('oq eh criptografa'), { nivel: 'tecnico', tema: 'seguranca e privacidade' });

    // O que não é parecido com a base continua sem trechos (não vira falso positivo)
    assert.deepEqual(recuperarTrechosFaq(base, 'xilofonecobalto'), []);
    assert.deepEqual(recuperarTrechosFaq(base, 'carango'), []);
    assert.deepEqual(recuperarTrechosFaq(base, 'qual o preco do bolo de morango?'), []);
  } finally {
    await amb.fechar();
  }
});

test('AB-021: prompt leva contexto geral com os termos do produto e orientação para entender a pergunta sem corrigir a escrita', async () => {
  const groq = await iniciarGroqFalso('O AideHandle é a plataforma que conecta o assistente que você já usa.');
  const amb = await criarAmbienteTeste({
    env: {
      GROQ_API_KEY: 'gsk_teste_segredo_nao_vazar',
      GROQ_API_URL: groq.url,
      CHAT_LIMITE_POR_VISITANTE: '20',
    },
  });
  try {
    const c = new Cliente(amb.baseUrl);
    const token = await tokenChat(c);

    const r = await c.postJson('/chat', { _csrf: token, mensagem: 'oq e o aidehandl' });
    assert.equal(r.status, 200);
    assert.equal(r.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 1);
    const corpo = groq.estado.chamadas[0];
    const prompt = corpo.messages[0].content;
    assert.match(prompt, /Contexto geral do produto/);
    assert.match(prompt, /principais termos do produto/);
    assert.match(prompt, /AideHandle é a plataforma/);
    assert.match(prompt, /AideBlog é o blog e a comunidade AideHandle/);
    assert.match(prompt, /assistente de IA, chatbot, robô e bot/);
    assert.match(prompt, /~handle é o endereço do assistente/);
    assert.match(prompt, /@handle é a pessoa responsável/);
    assert.match(prompt, /chave de API é a senha só daquele serviço/);
    assert.match(prompt, /escopo é o limite do que a chave pode fazer/);
    assert.match(prompt, /revogar é cancelar a chave/);
    assert.match(prompt, /MCP é o protocolo aberto/);
    assert.match(prompt, /criptografia embaralha mensagens/);
    assert.match(prompt, /FAQ são as perguntas frequentes/);
    assert.match(prompt, /Orientações expressas de compreensão/);
    assert.match(prompt, /palavra semelhante aos termos citados/);
    assert.match(prompt, /mesmo escrita errada/);
    assert.match(prompt, /sem pontuação/);
    assert.match(prompt, /concordância trocada/);
    assert.match(prompt, /frase incompleta/);
    assert.match(prompt, /em ordem incorreta/);
    assert.match(prompt, /sem corrigir a escrita dela/);
    assert.match(prompt, /sem comentar erros de digitação/);
    assert.match(prompt, /Pergunta sobre a plataforma/);
    assert.match(prompt, /O que é o AideHandle\?/);
    assert.match(prompt, /O AideHandle é a plataforma que dá um contato próprio ao seu assistente/);
    // A pergunta do usuário chega como foi escrita, sem correção automática
    assert.equal(corpo.messages[1].content, 'oq e o aidehandl');

    // Erro de escrita em pergunta do blog também chama o modelo e responde como blog
    const blog = await c.postJson('/chat', { _csrf: token, mensagem: 'qem escreve os artgos' });
    assert.equal(blog.status, 200);
    assert.equal(blog.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 2);
    const promptBlog = groq.estado.chamadas[1].messages[0].content;
    assert.match(promptBlog, /Pergunta claramente sobre o blog: responda como blog/);
    assert.match(promptBlog, /Quem escreve os artigos do AideBlog\?/);
    assert.equal(groq.estado.chamadas[1].messages[1].content, 'qem escreve os artgos');

    // Palavra incompleta e fora de ordem continua recuperando a base e chamando o provedor
    const incompleta = await c.postJson('/chat', { _csrf: token, mensagem: 'assistente conecta como' });
    assert.equal(incompleta.status, 200);
    assert.equal(incompleta.json.sem_base, false);
    assert.equal(groq.estado.chamadas.length, 3);
    assert.match(groq.estado.chamadas[2].messages[0].content, /Como conectar seu assistente em cinco minutos/);
  } finally {
    await amb.fechar();
    await groq.fechar();
  }
});
