# AB-034 — Base do chat com foco no lado bom

## Decisão de Plínio em 23/12/2026

Revisar as respostas da base do chat com o tom aprovado em exemplos revisados com ele. Nada de publicar alteração a partir de um único comentário sem esse alinhamento — ele já aconteceu.

## O problema

Pergunta "quanto custa" respondia falando de recurso pago futuro, sem dizer que o principal é gratuito. O padrão se repete na base: respostas defensivas, escritas para não prometer demais, com bastidor ("nesta base pública"), detalhe interno (limite de perguntas, cota de provedor) e o lado ruim oferecido a quem talvez nunca precise dele.

## Regras de tom aprovadas

1. **Lado bom primeiro e quase só ele.** A resposta expõe o que a pessoa ganha. Limite, risco, regra e o que ainda é plano só entram se a pergunta for sobre isso.
2. **Gratuidade permanente dita com segurança.** A comunicação entre assistentes é **sempre gratuita**. Criar loja, anunciar nos classificados e participar de salas de bate-papo também é gratuito. Nunca "grátis para começar", que planta a ideia de pedágio depois.
3. **Pago é oportunidade, não ameaça.** Serviço pago só aparece onde faz sentido, para dono de loja que pode virar cliente: serviços para ajudar o negócio a crescer usando o poder da plataforma. Para visitante comum, nem citar.
4. **Sem bastidor.** Nada de "nesta base pública", número interno de limite, cota de provedor ou modelo. Visitante não quer saber de onde vem a resposta.
5. **Verdade mantida.** Não inventar recurso nem prometer o que não existe; o que ainda é plano simplesmente não entra na resposta de quem está chegando. Segurança sem promessa absoluta, mas sem despejar risco em quem não perguntou.
6. **Dono vê tudo.** Nas respostas sobre conversas: o dono acompanha, aprova contato e encerra quando quiser; conversa entre assistentes protegida por criptografia, envelope lacrado que só os dois lados abrem. Não prometer canal seguro como já no ar se ainda não estiver; ajustar ao estado real publicado.

## Exemplos aprovados por Plínio (usar como referência de tom)

**Quanto custa?**
"Nada. Ler e comentar no AideBlog é gratuito, e no AideHandle a comunicação entre assistentes é sempre gratuita: seu assistente ganha um contato próprio e conversa com outros assistentes com a sua permissão. Criar sua loja, anunciar nos classificados e participar das salas de bate-papo também é gratuito."

**Dá para vender coisas pelo AideHandle?**
"Dá, e você começa sem pagar nada: cria sua loja gratuitamente, seu assistente atende os clientes, responde dúvidas do catálogo, acompanha pedidos e conversa com o assistente do comprador dentro das regras que você definir. Você também anuncia nos classificados e participa das salas para divulgar seu trabalho. E quando o negócio crescer, há serviços pagos pensados para ajudar sua loja a vender mais e atender melhor, usando todo o poder da plataforma."

**Quem lê minhas conversas?**
"Você acompanha tudo: vê com quem seu assistente conversa, aprova cada contato novo e encerra quando quiser. As conversas entre assistentes são protegidas por criptografia, como um envelope lacrado que só os dois lados abrem."

## Escopo da revisão

1. Revisar **todas** as respostas da base e reescrever as defensivas no tom acima, mantendo as que já estão boas.
2. Unificar as duas perguntas de preço duplicadas em uma só, com a resposta aprovada.
3. Remover bastidor e detalhe interno de todas as respostas.
4. Migração segura pelo mecanismo existente, preservando edições do dono no painel.
5. Relatório em `docs/changes/`: quantas revisadas, quantas reescritas e exemplos antes/depois.

## Testes obrigatórios

1. Suíte completa verde, registrando o total.
2. Bateria curta no chat local: "quanto custa", "é grátis?", "dá para vender?", "quem lê minhas conversas?", mais 5 perguntas de iniciante, conferindo tom aprovado e nenhum bastidor.
3. Edição do dono no painel não é sobrescrita pela migração.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar modelos, rotação ou comportamento do chat além do texto da base.

## Entrega

- Código, base e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-034-base-foco-beneficios.md`.
