# AB-031 — Atualizar o chat para ragmotor 0.3.0

## Contexto

O ragmotor 0.3.0 será publicado no npm com o RM-006: evidência oficial em todo resultado, saída limpa, proteção contra resposta cortada e sugestões melhores. O AideBlog ainda consome ragmotor 0.2.0 e usa o diagnóstico interno (`retrieval.debug`) para decidir a rotação em sem resposta com evidência.

Este bloco só deve ser executado depois que `ragmotor@0.3.0` estiver publicado no npm como `latest`.

## Objetivo

Atualizar a dependência do AideBlog para `ragmotor@0.3.0` e usar o campo oficial `evidence` na rotação, sem depender de diagnóstico interno.

## Regras obrigatórias

1. Atualizar `package.json` e o lockfile para `ragmotor@0.3.0`, instalado do npm.
2. A decisão de rotacionar em sem resposta passa a usar `evidence.hasEvidence` e `evidence.strength` do resultado oficial. Sem evidência, para no candidato atual; com evidência, sobe para o próximo, como no AB-027.
3. Remover a dependência de `retrieval.debug` no caminho normal do chat. Diagnóstico interno não pode ir para a saída pública.
4. Manter AB-026, AB-027, AB-028, AB-029 e AB-030 funcionando: rotação entre grupos, base ampliada, chat em partes, frase acolhedora e espera vencida rechecada.
5. Saída pública continua sem identificador interno, título interno, “a base diz”, rota crua, provedor ou modelo.
6. Resposta cortada não chega ao visitante; segmento nunca corta frase ou palavra.
7. Não alterar grupos, modelos, chaves ou `.env`.

## Testes obrigatórios

1. Suíte completa verde, registrando o total.
2. Sem resposta com evidência oficial sobe para o próximo candidato.
3. Sem resposta sem evidência para no candidato atual.
4. Resposta direta continua respondendo direto, inclusive com modelos em espera.
5. Sem resposta acolhedor em partes continua na ordem aprovada.
6. Nenhum diagnóstico interno na saída pública.
7. Teste de navegador desktop e celular do chat.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não publicar pacote npm.
- Não alterar conteúdo da base além do necessário para os testes.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-031-ragmotor-0-3.md`, com versão instalada e testes executados.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
