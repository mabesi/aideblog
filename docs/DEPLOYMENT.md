# Ambiente e publicação — AideBlog

Checklist operacional de segurança. Nenhum valor real de segredo deve ser escrito no repositório, em exemplos, issues, capturas ou logs.

## Variáveis obrigatórias/relevantes

Use `.env.example` como referência de nomes; preencha os valores apenas no ambiente de execução ou em um gerenciador de segredos.

- `SITE_URL`: URL pública HTTPS do blog. Quando ausente, a origem pública fixa `https://blog.aidehandle.com` é usada em canonical, Open Graph, JSON-LD, sitemap e compartilhamento; `Host` e `X-Forwarded-Proto` da requisição não são confiados para montar essas URLs.
- `COOKIE_SEGURO`: em produção com HTTPS os cookies já saem com `Secure` por padrão; use `COOKIE_SEGURO=1` para forçar ou `COOKIE_SEGURO=0` somente em desenvolvimento local via HTTP.
- `NODE_ENV=production` em produção.
- `DB_PATH`: caminho do SQLite fora de diretórios públicos, com permissão restrita ao usuário do serviço.
- `DONO_SENHA`: senha inicial forte do dono, opcional; quando definida, nenhum arquivo de senha é gerado.
- `DONO_SENHA_ARQUIVO`: caminho opcional para o arquivo temporário `0600` criado no primeiro boot quando `DONO_SENHA` não é informado. Leia, guarde em local seguro e remova o arquivo.
- `TRUST_PROXY`: use `TRUST_PROXY=1` somente quando houver um proxy reverso confiável na frente da aplicação (para que o limite de login/chat use o IP encaminhado corretamente). Sem proxy confiável, deixe vazio/0.
- Variáveis do provedor de chat (`MODEL_PROVIDER`, `MODEL_API_KEY`, `MODEL_BASE_URL`, `MODEL_NAME`, ou grupos numerados) e limites do chat (`CHAT_LIMITE_POR_VISITANTE`, `CHAT_JANELA_MINUTOS`, `CHAT_RETENCAO_LOGS_DIAS`, `CHAT_RETENCAO_PERGUNTAS_DIAS`).
- Limites de login opcionais: `LOGIN_MAX_TENTATIVAS`, `LOGIN_JANELA_MINUTOS`, `LOGIN_BLOQUEIO_SEGUNDOS`, `LOGIN_ATRASO_BASE_MS`.
- Retenção de dados: perguntas sem resposta do chat ficam até 90 dias (`CHAT_RETENCAO_PERGUNTAS_DIAS`) e são apagadas depois de revisadas ou vencidas; mensagens de contato ficam por 1 ano (`CONTATO_RETENCAO_DIAS`, padrão 365); logs do chat seguem `CHAT_RETENCAO_LOGS_DIAS` (padrão 30) com limite de 5.000 registros; sessões expiradas são removidas no boot, na manutenção periódica e a cada requisição. A retenção roda em `src/services/retencao.js`.
- Limites de escrita opcionais: `CONTATO_LIMITE_POR_VISITANTE`/`CONTATO_JANELA_MINUTOS` (padrão 5 em 10 min por IP e hash de e-mail), `COMENTARIO_LIMITE_POR_USUARIO`/`COMENTARIO_JANELA_MINUTOS` (padrão 5 em 10 min por usuário e IP), `API_LIMITE_ESCRITA`/`API_LIMITE_ARTIGOS`/`API_LIMITE_COMENTARIOS`/`API_JANELA_MINUTOS` (padrão 30 artigos e 20 comentários em 10 min por chave) e `MODERACAO_LIMITE_POR_CHAVE` (padrão 30 em 10 min por chave).

## Primeiro boot

- Com `DONO_SENHA` definida, a conta do dono usa a senha informada e nada é impresso.
- Sem `DONO_SENHA`, uma senha aleatória é gravada em `DONO_SENHA_ARQUIVO` (ou em `dono-senha-inicial.txt` ao lado do banco) com permissão `0600`. A senha nunca é impressa no stdout.
- Depois de guardar a senha em local seguro, remova o arquivo temporário e faça login para administrar o painel.

## Higiene de segredos e publicação

- Nunca versione `.env`, chaves de API, hashes de banco, `data/*.sqlite` nem o arquivo de senha inicial (o `.gitignore` cobre esses caminhos e libera apenas `.env.example`).
- Não execute `scripts/criar-chave.js` ou `scripts/criar-dono.js` em logs de CI compartilhados nem cole as saídas em issues, capturas ou conversas. A chave de API aparece uma única vez.
- Em caso de vazamento: revogue a chave no painel, troque a senha do dono, revise edições recentes de artigos e o registro de moderação, e só depois publique uma correção pelo processo aprovado.
- HSTS (`Strict-Transport-Security`) e o redirecionamento HTTPS devem ser confirmados também na borda/proxy antes de publicar; nenhuma alteração de VPS, DNS, Caddy ou Hostinger faz parte deste repositório.

## Verificação local

```bash
npm test
npm run test:browser
```
