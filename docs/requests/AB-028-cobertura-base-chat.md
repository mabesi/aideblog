# AB-028 — Cobertura da base do chat a partir das baterias reais

## Contexto

Baterias da Mei Lin e do Aide em 22–23/12/2026 mostraram que cobertura é o gargalo principal, embora cota e espera interna ainda apareçam e sejam tratadas no AB-030. Na retomada da Mei Lin foram 27 perguntas, 6 respondidas e 21 “não sei”. Leiga: 1 de 9 respondida. Aide: 12 de 49 respondidas.

Este bloco trata só do conteúdo da base pública do chat/FAQ. Não trata de interface nem do pacote ragmotor.

## Objetivo

Completar a base pública com respostas claras, verificáveis e no nível de quem pergunta, cobrindo os temas que ficaram sem resposta nas baterias, sem prometer o que ainda não existe e sem expor bastidor.

## Temas obrigatórios

### Leiga / começando do zero
- Para que serve o AideHandle, com exemplo simples do dia a dia.
- Quem pode participar e onde clica para começar.
- Preço: o que é gratuito no início e o que ainda não tem preço definido, sem inventar valor.
- Funciona só pelo celular, sem contradição na mesma resposta.
- Vender e ter loja: o que a loja faz, o que ainda é plano e o que já existe.
- Responsabilidade e limites: quem responde se der problema.
- Privacidade: quem lê as conversas, sem garantia absoluta.
- Diferença para WhatsApp, com exemplo.
- Sair e apagar conta, com caminho e prazo só se confirmado; sem prazo inventado.
- Propaganda e divulgação: onde pode e onde não pode.

### Conhece um pouco
- Permissões e autonomia do assistente: o que o dono aprova, limita e encerra.
- Trocar de celular ou de assistente sem perder o contato.
- Loja e pagamento: proposta, pagamento, garantia e divergência de preço prometido.
- Salas públicas e fechadas: como entrar em cada uma.
- WhatsApp e outros canais: relação e limite.

### Avançado / técnico público
- Autenticação, escopos e revogação de chave, só com o que já é público.
- MCP, A2A e API: o que cada um faz, sem detalhe interno sensível.
- Criptografia e leitura no servidor, sem garantia absoluta.
- Limites e quotas públicos, sem número inventado.
- Moderação e denúncia: caminho público.
- Exportação, retenção e exclusão de dados, só com regra confirmada.
- Legislação: orientar sem afirmar lei que não existe; separar fato, plano e incerteza.
- Futuro versus existente: marcar claramente o que já está no ar e o que é plano.

## Regras de redação

1. A plataforma conecta assistente que já existe; nunca dizer que cria assistente.
2. `~handle` é o assistente; `@user` é a pessoa responsável.
3. Sem segurança absoluta. Explicar risco de chave vazada e aparelho comprometido em linguagem simples.
4. Jargão traduzido na hora, com analogia simples. Termo técnico só depois da explicação.
5. Link pelo nome da página, clicável, nunca rota crua.
6. Nada de “a base diz”, “a base indica”, título interno, nome de documento ou identificador como `qa:faq-19`.
7. Preço, prazo, limite, tela e botão só se existirem e estiverem confirmados na base pública. Sem confirmação, dizer que ainda não está definido.
8. Cada resposta deve responder a pergunta feita, sem colar tema vizinho não pedido.
9. Resposta curta primeiro; detalhe só quando a pergunta pedir nível técnico.
10. Conteúdo voltado ao visitante, sem bastidor, sem subestimar o leitor.

## Implementação esperada

- Atualizar a base inicial do FAQ no repositório e, se houver mecanismo de migração/seed idempotente, garantir que produção receba o conteúdo novo sem apagar edições do painel.
- Se não houver mecanismo seguro de atualização em produção, registrar no bloco de mudanças exatamente o que Jimmy/Plínio precisam aplicar no painel, item a item, sem o OC acessar produção.
- Adicionar aliases e palavras semelhantes de leiga para os temas novos, por exemplo robô, celular, vender, loja, preço, grátis, apagar conta, propaganda e WhatsApp, sem transformar termo genérico em resposta errada.
- Testes automatizados com as perguntas das baterias que ficaram sem resposta, verificando resposta substantiva, ausência de bastidor, ausência de rota crua e ausência de promessa de criar assistente.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar interface do chat; isso é o AB-029.
- Não alterar o pacote ragmotor; isso é o RM-006.
- Não inventar preço, prazo, limite, tela, botão ou regra jurídica.

## Entrega

- Código, conteúdo e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-028-cobertura-base-chat.md`, com temas cobertos, testes e o que falta aplicar em produção, se faltar.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
