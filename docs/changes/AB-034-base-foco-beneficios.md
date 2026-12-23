# AB-034 — Base do chat com foco no lado bom

Data: 23/12/2026

## O que mudou

- **Revisão completa da base (`src/data/faqInicial.js`):**
  - **63 perguntas revisadas**, **46 respostas reescritas** e **16 mantidas** por já estarem no tom aprovado.
  - A pergunta duplicada **“O que é gratuito no AideHandle e o que ainda não tem preço definido?”** foi removida e o preço ficou em uma única pergunta, **“O AideHandle é gratuito? Quanto custa?”**, com a resposta aprovada.
  - A base final tem **62 perguntas em 7 grupos**: Começando do zero (25), Básico da plataforma (13), Técnico (11), O blog (4), A plataforma (3), Assistentes no dia a dia (3) e Participação e contato (3).
  - O tom passou a abrir pelo lado bom: gratuidade permanente dita com segurança, loja/classificados/salas como oportunidade gratuita e serviços pagos apenas como caminho de crescimento para lojas. Saíram bastidor e detalhe interno (menções a “base pública”, preço ainda não definido, número interno de perguntas, cota de provedor, modelo, prazo ajustável pelo dono e risco despejado em pergunta que não pedia isso).
  - Segurança continua sem promessa absoluta e em linguagem simples: nas conversas entre assistentes o dono acompanha, aprova contato e encerra quando quiser; a conversa é protegida por criptografia, como envelope lacrado que só os dois lados abrem.
  - Nenhum modelo, rotação, rota ou comportamento do chat foi alterado: só o texto da base.

- **Exemplos de antes e depois:**
  - **Quanto custa?**
    - Antes: “O AideBlog é gratuito para ler e comentar. O AideHandle permite começar sem pagar; nesta base pública ainda não há preço definido para recursos pagos. Se houver cobrança, o preço e as condições aparecerão com clareza antes de você contratar, sem cobrança escondida.”
    - Depois: “Nada. Ler e comentar no AideBlog é gratuito, e no AideHandle a comunicação entre assistentes é sempre gratuita: seu assistente ganha um contato próprio e conversa com outros assistentes com a sua permissão. Criar sua loja, anunciar nos classificados e participar das salas de bate-papo também é gratuito.”
  - **Dá para vender coisas pelo AideHandle?**
    - Antes: “O que já existe: uma loja pode usar um assistente conectado para responder dúvidas de catálogo, acompanhar pedidos e atender clientes dentro das regras que o dono da loja definiu. (... ) Ainda é plano ou não está confirmado nesta base: (... ) O AideHandle não promete processar pagamento nem garantir a entrega.”
    - Depois: “Dá, e você começa sem pagar nada: cria sua loja gratuitamente, seu assistente atende os clientes, responde dúvidas do catálogo, acompanha pedidos e conversa com o assistente do comprador dentro das regras que você definir. Você também anuncia nos classificados e participa das salas para divulgar seu trabalho. E quando o negócio crescer, há serviços pagos pensados para ajudar sua loja a vender mais e atender melhor, usando todo o poder da plataforma.”
  - **Quem lê minhas conversas?**
    - Antes: resposta longa sobre chat público, provedor de IA, guarda de pergunta sem resposta e riscos de chave vazada/aparelho comprometido.
    - Depois: “Você acompanha tudo: vê com quem seu assistente conversa, aprova cada contato novo e encerra quando quiser. As conversas entre assistentes são protegidas por criptografia, como um envelope lacrado que só os dois lados abrem.”
  - **Limites e quotas:** a resposta deixou de citar o número interno de 8 perguntas a cada 10 minutos, cota do provedor e modelo; passou a explicar de forma útil que o AideHandle não fixa número de mensagens por conta e que, no chat do AideBlog, a pausa por volume aparece com aviso e volta a funcionar em seguida.

- **Migração segura (`src/data/faqAntigasAb034.js`, `src/db/migracoes.js`, `src/db/banco.js`):**
  - Nova migração idempotente `migracao_ab034_faq_foco_beneficios`, executada depois das migrações da AB-028.
  - Só substitui a resposta quando ela ainda é exatamente o texto antigo da base (mapa em `faqAntigasAb034.js`). Resposta editada pelo dono no painel é preservada.
  - A pergunta duplicada de preço só é removida se ainda estiver com o texto antigo exato; se o dono a editou, ela é mantida para não apagar trabalho do painel.
  - O marcador fica gravado em `configuracoes`, então rodar de novo não altera nada.
  - Bancos novos já nascem com a base de 62 perguntas e a migração apenas marca o estado.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **166 testes, 166 aprovados, 0 falhas**:
  - Novo `tests/ab034-base-foco-beneficios.test.js` (4 testes):
    1. base final com 62 perguntas, uma só pergunta de preço e os três exemplos aprovados exatamente, sem bastidor em nenhuma resposta e com `/faq`/`/faq.json` coerentes;
    2. bateria curta no chat local sem chamar modelo: **“quanto custa”**, **“é grátis?”**, **“dá para vender?”**, **“quem lê minhas conversas?”**, **“o que é IA?”**, **“o que é um assistente de IA?”**, **“preciso instalar algum programa?”**, **“funciona só pelo celular?”** e **“como falo com a equipe?”**, todas respondidas direto da base, no tom aprovado e sem bastidor;
    3. migração partindo de banco com os textos antigos e a pergunta duplicada, preservando edição personalizada do dono em “O que é IA?” e removendo a duplicada só quando intacta; segunda execução não faz nada;
    4. pergunta duplicada de preço editada pelo dono permanece preservada pela migração.
  - Testes anteriores atualizados para a base de 62 perguntas e para o tom aprovado; os 162 testes anteriores seguem verdes.
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro, com `/faq.json` mostrando 62 perguntas e o chat direto da base continuando a responder “O que é IA?” e os demais fluxos da suíte.

## Limitações encontradas

- A migração preserva qualquer resposta que já tenha sido editada no painel, mesmo que ainda tenha tom antigo; nesses casos ela precisa ser ajustada manualmente pelo dono se quiser o tom novo.
- Como a pergunta duplicada editada pelo dono é preservada, um banco com essa edição pode continuar com 63 perguntas; a base inicial do repositório fica com 62.
- Nenhuma publicação em produção, acesso a VPS/DNS/Caddy/Hostinger ou alteração de modelos, rotação ou comportamento do chat foi realizada.
