# AB-023 — Refatorar o chat do blog usando o pacote ragmotor

## Objetivo

Substituir o RAG simplificado interno do AideBlog pelo pacote npm `ragmotor`, mantendo o comportamento atual do chat e ganhando: resposta direta da base sem chamar o modelo, busca por sentido com desempate por contexto, reconhecimento de pergunta mal escrita, saída limpa com links separados, erro padronizado e marca de pergunta sem resposta.

## Contexto

- O chat atual (AB-012 a AB-021) usa busca por palavras no FAQ e chama o modelo em toda pergunta. A cota gratuita do provedor atual travou a bateria de testes em 15 de 50 perguntas.
- O `ragmotor` é o motor separado desse RAG, publicado no npm. Ele é puro: não entrega base nem painel. O blog continua dono da base, do painel e da exibição.
- Modelo de teste definido pelo dono: **SubQ Savant 1.4 Free** (chamadas infinitas, limite só de tempo de uso), via OpenCode Go. A configuração do provedor e do modelo vem de variáveis de ambiente, nunca fixa no código.
- A chave do modelo entra direto no ambiente do servidor, colocada pelo dono. Nunca no repositório, nunca no chat.

## Especificação

### Dependência

- Adicionar `ragmotor` como dependência de execução no `package.json`, versão mais recente publicada.
- Remover o código interno que o motor substitui: busca por palavras do FAQ para o chat, montagem do pedido ao modelo, limpeza da resposta e classificação de erro do provedor. Não deixar código morto duplicado.

### Base fornecida ao motor

- Perguntas e respostas: FAQ publicado marcado para blog ou ambos, com pergunta, resposta e tema (grupo do FAQ).
- Documentos: artigos publicados com a configuração "entra na base de conhecimento" ligada, entregues como documento solto (título e texto em Markdown puro). O motor fatia por assunto.
- A base é remontada a cada mudança de FAQ ou artigo, sem reiniciar o servidor. Cache com invalidação na escrita do painel.
- Só entra o que já está publicado para humanos. Nada de desenho interno, regra de moderação, limite exato ou dado além do perfil público.

### Termos e contexto

- Termos do produto: AideHandle, AideBlog, classificados, Cyber Market, lojas, salas, conexão, assistente, chave, selos, comunidade, FAQ, artigo, guia, rascunho, publicação, comentário, autor, categoria, tag, novidades, conta, entrar, instalar, preço, gratuito, vender, apagar conta.
- Sinônimos do dono: robô, bot e chatbot para assistente; grátis para gratuito; e os vínculos de palavras semelhantes já cadastrados no painel, que continuam gerenciados lá e são passados ao motor.
- Contexto de termos corrigido: `~handle` é o endereço do assistente; `@user` é a pessoa responsável. Nunca `@handle` para pessoa. Se o motor devolver aviso de termo inconsistente, registrar em log do servidor, sem mostrar ao visitante.
- Regras de redação passadas ao motor: responder só com o que está na base; plataforma conecta assistente que já existe, nunca promete criar assistente; sem garantia de segurança absoluta, admitindo riscos como chave vazada ou aparelho comprometido; termo técnico traduzido na hora com analogia simples ("chave" é "senha só daquele serviço"); link pelo nome da página, nunca rota crua; nível da resposta acompanha o nível da pergunta, na dúvida simples com porta aberta; pergunta ambígua é prioritariamente sobre o AideHandle, podendo complementar com o blog como comunidade; tela, botão ou passo só citado se estiver literalmente na base.

### Conversa e exibição

- Contexto anterior: últimas 3 ou 4 interações mais resumo curto de nível e tema, mantidos no navegador, sem guardar conversa no servidor.
- Cabeçalho do chat: ícone/avatar e "Assistente de IA do AideBlog", com identificação como IA no início da conversa.
- Saída do motor: texto pronto e links separados `{ name, address }`. A interface monta link clicável pelo nome. Só domínios conhecidos viram link; URL fora da lista fica como texto.
- Sem resposta (`semResposta`): mensagem acolhedora oferecendo temas que o chat sabe e pergunta vizinha que ele responde, sem sugerir o tema recém-perguntado; havendo opções de palavra, perguntar "Por acaso você não estava se referindo a <palavra> ou <palavra>?". Contato é último recurso, nunca única saída. Guardar a pergunta para revisão no painel, como no AB-018, marcando a origem blog.
- Erro padronizado do motor: cota mostra contador e tempo exato de espera quando o provedor informar; falha temporária mostra botão de tentar de novo; erro de configuração mostra mensagem educada sem detalhe interno. Visitante nunca vê erro genérico.
- Acessibilidade: sem duplicar mensagens no texto acessível. Resposta termina a frase, sem truncamento. Markdown nunca cru na resposta.

### Limites

- Manter o limite interno por visitante configurável por variável de ambiente. O afrouxamento feito para teste volta ao padrão de 8 perguntas a cada 10 minutos, salvo variável dizendo outra coisa.

## Critérios de aceite

- Chat responde pergunta parecida com o FAQ sem chamar o modelo (conferível em log ou teste).
- Pergunta mal escrita de termo da plataforma é entendida: "aidhande", "andehandle", "coneçao", "conetar".
- "para que serve isso aqui" responde pela plataforma primeiro, com o blog como comunidade.
- "como conecta o asistente" e "meu robo fala com outro sem eu deixa" são entendidas e respondidas sem trocar `@user` por `@handle`.
- Pergunta sem resposta guarda a pergunta para revisão e oferece temas que sabe.
- Erro de cota e falha temporária mostram as mensagens padronizadas, sem erro genérico.
- Nenhuma chave, token ou segredo no repositório.
- Testes existentes verdes e testes novos cobrindo: resposta direta sem modelo, base remontada após edição no painel, sem resposta guardada, erro padronizado exibido.
- Registrar a etapa em `docs/changes/` com os testes executados.

## Fora do escopo

- Mudar layout, categorias, menu ou qualquer tela além do comportamento do chat.
- Publicar em produção. Publicação só com aprovação registrada do dono.
- Alterar o pacote ragmotor. Problema no motor vira proposta no repositório dele.
