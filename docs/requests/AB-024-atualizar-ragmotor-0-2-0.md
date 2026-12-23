# AB-024 — Atualizar o chat do AideBlog para ragmotor 0.2.0

Status: approved
Data da decisão: 2026-12-22

## Objetivo

Atualizar a dependência do chat do AideBlog de `ragmotor@0.1.1` para
`ragmotor@0.2.0`, aproveitando BM25F/IDF, stemming leve, aliases,
palavras-chave, decisão direta por margem e `updateBase`, sem perder o
comportamento já aprovado do chat.

O AB-023 já está aplicado em produção com `ragmotor@0.1.1`. Esta etapa é a
atualização do motor; publicação em produção continua sendo etapa separada,
com aprovação registrada do dono.

## Fato já verificado

A troca simples da dependência para `0.2.0` foi testada fora do repositório e
quebrou 2 dos 106 testes:

1. `aidhande` deixou de responder direto da base e caiu em sem resposta.
2. `o que é robo` deixou de ligar o sinônimo cadastrado ao termo da base na
   resposta direta.

Portanto, não basta subir a versão. A integração precisa alimentar o motor
novo do jeito que ele espera e provar que os casos aprovados continuam
passando.

## Escopo

### 1. Dependência

- Fixar `ragmotor` em `0.2.0` exato no `package.json` e atualizar o
  `package-lock.json`.
- Manter `ragmotor` como única dependência de execução.
- Não alterar o pacote ragmotor nesta etapa. Se o defeito for do motor,
  registrar a evidência e parar para proposta no repositório dele.

### 2. Base entregue ao motor

- FAQ publicado continua sendo a fonte das perguntas/respostas, com destino
  `blog`/`ambos`, tópico, links e ids estáveis.
- Artigos publicados com `incluir_no_chat` continuam documentos soltos.
- Adicionar `aliases` e `keywords` de forma determinística a partir do
  conteúdo já publicado e dos termos/sinônimos cadastrados, sem inventar fato
  novo:
  - aliases são formas alternativas reais de perguntar o mesmo item;
  - keywords são termos discriminativos do item, não texto de resposta;
  - respeitar os limites do motor: até 20 aliases e 30 keywords por item;
  - deduplicar após normalização e ignorar valores vazios.
- Termos de produto de uma palavra e sinônimos do painel precisam continuar
  reconhecíveis quando a pessoa escreve só o termo, com erro ou pelo
  sinônimo. Casos mínimos: `aidhande`, `andehandle`, `coneçao`, `conetar`,
  `o que é robo` e sinônimo cadastrado no painel.
- Se aliases/keywords derivados não bastarem, ajustar somente a configuração
  pública `retrieval` do motor, com valores justificados pelos testes. Não
  enfraquecer a decisão direta a ponto de responder tema errado: pergunta sem
  relação continua sem resposta e pergunta ambígua continua priorizando
  AideHandle.
- Usar `updateBase` quando a assinatura da base mudar, em vez de recriar o
  motor inteiro, preservando configuração, modelo, termos, sinônimos, regras
  e contato. Falha ao preparar a nova base mantém a base anterior ativa.
- `getStats()` pode ser usado só para diagnóstico interno/log mínimo; nada de
  estatística interna na resposta ao visitante.

### 3. Comportamento preservado

- Resposta direta da base sem chamar o modelo quando a evidência basta.
- Modelo só quando o motor decide; provedor/modelo/chave continuam vindo do
  ambiente do servidor, sem nome ou chave fixos no código.
- Contexto anterior continua no navegador, últimas 4 interações e resumo de
  nível/tema; servidor não persiste conversa.
- Saída limpa, links separados por nome, só domínios conhecidos viram link.
- Sem resposta guarda só a pergunta, com origem `blog`, e oferece opções/
  temas/Contato como hoje.
- Erros padronizados de cota, falha temporária e configuração, sem detalhe
  interno ao visitante.
- Regras de redação atuais permanecem: conecta assistente existente, nunca
  promete criar; sem segurança absoluta; jargão traduzido; link pelo nome;
  nível acompanha a pergunta; `~handle` é o assistente e `@user` é a pessoa.
- Limite interno por visitante continua configurável por ambiente, com padrão
  de 8 perguntas a cada 10 minutos quando o ambiente não disser outra coisa.

### 4. Testes

- Atualizar o teste que fixa a versão da dependência para `0.2.0`.
- Adicionar teste específico AB-024 cobrindo:
  - dependência exata `0.2.0` e única dependência de execução;
  - `aidhande` e `andehandle` respondendo direto, sem chamar o modelo;
  - `o que é robo` e sinônimo do painel respondendo pelo termo ligado;
  - aliases/keywords presentes na base entregue ao motor, dentro dos limites;
  - edição de FAQ/artigo/sinônimo atualizando a base sem reiniciar o servidor;
  - pergunta sem relação continuando sem resposta e guardada com origem
    `blog`;
  - pergunta ambígua priorizando AideHandle e pergunta do blog como blog.
- Rodar a suíte completa e o teste de navegador existente.
- Nenhum teste pode chamar provedor real nem depender de chave real.

### 5. Registro

- Registrar a etapa em `docs/changes/AB-024-atualizar-ragmotor-0-2-0.md` com
  o que mudou, como aliases/keywords são derivados, qualquer ajuste de
  `retrieval` e o motivo, testes executados e limites conhecidos.
- Atualizar README/API somente onde a versão ou o comportamento público mudar.

## Fora do escopo

- Publicar em produção.
- Trocar provedor/modelo ou colocar chave em código, documento ou chat.
- Alterar layout, categorias, artigos de exemplo ou regras de moderação.
- Alterar o pacote ragmotor.
- Retomar a revisão ampla do chat cancelada pelo dono.

## Critérios de aceite

- `package.json` fixa `ragmotor@0.2.0` e o lockfile acompanha.
- Suíte completa verde, incluindo os 2 casos que quebravam na troca simples.
- Teste de navegador verde em desktop e celular.
- Chat responde direto nos casos de termo único com erro/sinônimo, sem chamar
  o modelo.
- Sem resposta, ambiguidade, links, contexto, limites e erros padronizados
  preservados.
- Nenhum segredo, chave ou dado privado entrou no repositório.
- Etapa registrada em `docs/changes/AB-024-atualizar-ragmotor-0-2-0.md`.
