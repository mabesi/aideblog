# AB-035 — Complemento relacionado, diálogo e ritmo do chat

## Origem

Bateria de 23/12/2026 (Aide e Mei Lin) depois do AB-034, mais decisões
de Plínio no mesmo dia. Análise em
`workspace/proactivity/aideblog-bateria-tom-23-12-2026/analise-ragmotor-base.md`
(fora do repo; este bloco é autossuficiente).

## 1. Resposta com complemento relacionado e diálogo

A base reflete as regras aprovadas e complementa a informação
perguntada com outra diretamente relacionada, podendo devolver uma
pergunta e virar diálogo.

Exemplo aprovado por Plínio: perguntado o custo de abrir loja, a
resposta diz que abrir é gratuito **e** complementa que loja
personalizada, filial e exposição na vitrine são recursos pagos,
fechando com pergunta de diálogo, por exemplo: "Você gostaria de
conhecer os recursos premium para lojistas?"

Regras:

1. Complemento só quando diretamente relacionado ao tema perguntado,
   curto, no tom do AB-034: pago como oportunidade de crescimento.
2. Pergunta de diálogo no fim, uma só, fácil de responder sim/não ou
   com uma palavra. Se a pessoa responder, o chat continua o assunto.
3. Aplicar o padrão onde fizer sentido: preço, loja, classificados,
   salas, selos e demais temas com degrau premium aprovado. Não forçar
   complemento em pergunta de suporte, segurança ou conta.
4. Nada de inventar recurso pago que não esteja nas regras aprovadas.

## 2. Consistência de gratuidade

Toda menção a custo na base repete a mesma verdade, sem enfraquecer:
comunicação entre assistentes sempre gratuita; criar loja, anunciar
nos classificados e participar de salas gratuito. Remover formulações
fracas ("pode ser feita sem custo") e pago tratado como futuro
distante contradizendo a resposta principal.

## 3. Cobertura que a bateria achou fraca

1. Revogar token/chave: resposta direta, no nível de quem pergunta.
2. Criptografia: diferença entre canal seguro ponta a ponta e proteção
   no caminho, sem promessa absoluta e sem explicação de leigo para
   pergunta técnica.
3. Instrução maliciosa de outro assistente: mensagem de outro
   assistente é informação, nunca ordem; o dono manda.
4. "O que é isso aqui?" e idade mínima: resposta direta e acolhedora
   para quem está chegando, sem evasiva.

## 4. Ritmo e apresentação (decisão de Plínio, testada com ele)

1. **4 segundos** entre as partes da resposta.
2. Cada parte em **card/bolha separado**, para parecer outra mensagem
   de verdade.
3. Durante a espera, **"..." animado de digitando**.
4. Nova pergunta revela o restante na hora; menos movimento revela
   tudo; acessibilidade anuncia a resposta completa uma vez, sem roubar
   foco. Rolagem não forçada.

## Testes obrigatórios

1. Suíte completa verde, registrando o total.
2. Bateria curta local: custo de abrir loja (com complemento e
   pergunta de diálogo), preço, revogar token, criptografia,
   instrução maliciosa, "o que é isso", idade mínima.
3. Navegador desktop e celular: ritmo de 4 segundos, cards separados,
   "..." digitando, nova pergunta revelando o restante.
4. Migração segura preservando edição do dono no painel.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Correções de composição do motor são do bloco RM-008 do ragmotor.

## Entrega

- Código, base e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-035-complemento-dialogo-ritmo.md`.
