# AB-028 — Cobertura da base do chat a partir das baterias reais

Data: 23/12/2026

## O que mudou

- **Base inicial do FAQ (`src/data/faqInicial.js`):** o FAQ inicial passou de 43 para **63 perguntas em 7 grupos** (26 em Começando do zero, 13 em Básico da plataforma, 11 em Técnico, 4 em O blog, 3 em A plataforma, 3 em Assistentes no dia a dia e 3 em Participação e contato). As 20 perguntas novas cobrem os temas obrigatórios das baterias, todas com destino `ambos`:
  - **Leiga / começando do zero:** para que serve a plataforma com exemplo do dia a dia; como conectar o assistente e por onde começar; quem pode participar e onde começar; o que é gratuito e o que ainda não tem preço definido; o que uma loja já pode fazer e o que ainda é plano.
  - **Conhece um pouco:** diferença entre AideHandle e WhatsApp com exemplo; o que o assistente pode fazer sozinho e o que precisa de aprovação; trocar de celular ou assistente sem perder contatos; proposta, pagamento, garantia e divergência de preço em loja; entrada em sala pública e sala fechada; relação e limite com WhatsApp e outros canais; quem lê as conversas; como denunciar conversa ou conteúdo.
  - **Avançado / técnico público:** autenticação, escopos e revogação de chave de API; diferença entre MCP, A2A e API; quem consegue ler mensagem com criptografia; limites e quotas públicos; exportação, retenção e exclusão de dados; o que depende da legislação; o que já existe hoje e o que ainda é plano.
- **Respostas existentes ajustadas sem prometer o que não existe:**
  - Preço/gratuidade: explica que o AideBlog é gratuito, o AideHandle permite começar sem pagar e ainda não há preço definido na base pública para recursos pagos.
  - Vender/loja: separa o que já existe (atendimento de catálogo/pedidos) do que ainda é plano (loja própria com vitrine e pagamento dentro do AideHandle) e deixa claro que pagamento/entrega não são garantidos pela plataforma.
  - Celular: remove a contradição de “funciona só pelo celular” x “configuração mais fácil no computador”; o uso do blog/chat é pelo navegador do celular e a configuração de assistente próprio pode ser feita no aparelho ou no computador conforme o assistente.
  - Responsabilidade: quem conectou responde pelo assistente e permissões; blog/plataforma respondem por manter o serviço e orientar, sem garantia de que outro assistente/loja/pessoa cumpra o combinado nem segurança absoluta.
  - Sair/apagar conta: mantém o caminho pelo botão de sair e pela página de Contato e registra que não há prazo automático publicado; a equipe confirma o prazo aplicável.
  - Propaganda/divulgação: diferencia onde pode divulgar (perfil e conversa que aceitou o assunto) de onde não pode (mensagem em massa, spam e fora do assunto).
  - O que é o AideHandle: acrescenta o para que serve e um exemplo simples do dia a dia.
  - A pergunta antiga sobre WhatsApp foi mantida, e uma nova pergunta traz a comparação com exemplo pedido, sem competir com a resposta direta de `aidhande`/`andehandle`.
- **Sem bastidor ou invenções:** as respostas novas e ajustadas não citam base interna, documento, identificador, diagnóstico, rota crua nem URL crua; não há promessa de criar assistente, preço, prazo, limite, tela, botão ou lei inventados. Onde ainda não há definição, o texto diz que não está confirmado ou que depende da legislação/regra aplicável. Links são mencionados pelo nome da página (“página de Contato”, “Política de Privacidade”, “página Entrar”, “página de conexão”).
- **Palavras semelhantes (`src/data/sinonimosIniciais.js`):** além das quatro iniciais, entraram vínculos de leiga para os temas novos: `app → aplicativo`, `telefone`/`smartphone → celular`, `venda → vender`, `loja → lojas`, `valor`/`custo → preço`, `deletar`/`excluir → apagar`, `anuncio`/`divulgacao → propaganda` e `zap → whatsapp`. Robô e grátis continuam cobertos. Uma pergunta genérica como “qual o valor do bolo de morango?” continua caindo no sem resposta, sem virar resposta errada por causa do sinônimo.

## Migração segura e produção

- **Migração idempotente (`src/db/migracoes.js`, `src/db/banco.js`):**
  - `garantirCoberturaFaqAb028` (marcador `migracao_ab028_faq_cobertura`) insere as 20 perguntas novas somente quando ainda não existem, na ordem final de cada grupo, e atualiza as 7 respostas antigas somente quando o texto ainda é exatamente o texto inicial anterior à AB-028. Respostas editadas pelo dono no painel são preservadas; grupos existentes mantêm ordem e edições; se um grupo não existir, é criado ao final. Rodar de novo não altera nada.
  - `garantirSinonimosCoberturaAb028` (marcador `migracao_ab028_sinonimos_chat`) insere os vínculos iniciais com `INSERT OR IGNORE`, sem apagar vínculos criados pelo dono; rodar de novo não altera nada.
  - Em banco novo, o seed já cria o FAQ com 63 perguntas e as migrações apenas marcam os marcadores como aplicados. Em banco existente, a próxima subida do código aplica o conteúdo novo automaticamente, sem apagar edições do painel.
- **Ação manual em produção:** nenhuma edição de painel é obrigatória para receber o conteúdo, pois a migração segura está no repositório. Basta a publicação normal do código pelo responsável; nenhum acesso a VPS, DNS, Caddy, Hostinger, `.env`, chaves ou produção foi feito nesta etapa. Se o dono tiver editado manualmente alguma das 7 respostas antigas, a versão dele continua valendo e só as perguntas novas entram.
- **Fora de escopo preservado:** nenhuma alteração de interface do chat (fica para AB-029), nenhuma alteração no pacote `ragmotor` (fica para RM-006), nenhum preço/prazo/limite/tela/regra jurídica inventados.

## Testes executados

- `node --check` em todos os arquivos `.js` de `src`, `scripts` e `tests`.
- `npm test` — **141 testes, 141 aprovados, 0 falhas**:
  - Novo `tests/ab028-cobertura-base-chat.test.js` (4 testes): FAQ com 63 perguntas/7 grupos e 20 perguntas novas substantivas sem bastidor, rota crua, URL crua ou promessa de criar assistente; 23 perguntas das baterias (leiga, conhece um pouco e técnica) respondidas direto da base pelo chat com conteúdo esperado e sem chamar modelo; palavras semelhantes de leiga ligadas ao termo certo sem transformar pergunta genérica em resposta errada; migração AB-028 inserindo as 20 perguntas, atualizando só respostas antigas intactas, preservando resposta editada pelo dono e sinônimo personalizado, e sendo idempotente.
  - Testes anteriores atualizados para os novos totais do FAQ (63 perguntas; 58 `ambos`, 5 `blog`; grupos 26/13/11/4/3/3/3), novos sinônimos iniciais e o alvo de despublicação do chat; suíte anterior permanece verde.
- `npm run test:browser` — **OK** em desktop e celular, temas claro/escuro, home, categorias, logos, FAQ, chat com respostas diretas/links/contexto/fallback/limite, artigos, perfis, painel, login e contato; a checagem de navegador do `/faq.json` foi atualizada para as 63 perguntas.

## Limitações encontradas

- As perguntas exatas das baterias externas não estavam versionadas no repositório; os testes usam 23 formulações naturais derivadas dos temas obrigatórios do bloco e cobrem todas as seções pedidas.
- Perguntas totalmente fora da base continuam sem resposta; o novo conteúdo aumenta a cobertura dos temas, mas não altera o motor de recuperação nem cria respostas para assuntos não previstos.
- A AB-028 não publica em produção; a aplicação automática das migrações ocorre quando o código for publicado pelo responsável.
