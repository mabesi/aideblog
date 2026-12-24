# AB-041 — Segurança: propostas 0001, 0003, 0005 e 0008

Data: 2026-12-23

## Propostas

| Proposta | Tema | Status |
| --- | --- | --- |
| 0001 | Proteção contra abuso no login e limites de senha | **Implementada** |
| 0003 | Limite do chat resistente à troca de cookie e controle de abuso | **Implementada** |
| 0005 | Cookies, headers, cache e higiene de sessão | **Implementada** |
| 0008 | Manuseio de segredos e higiene de implantação | **Implementada** |
| 0002, 0004, 0006, 0007, 0009 | Demais propostas da auditoria | Permanecem propostas, sem implementação |

Escopo executado conforme `docs/requests/AB-041-seguranca-propostas.md`. Nenhuma publicação em produção, acesso a VPS, DNS, Caddy ou Hostinger foi realizado; nenhum `.env` real, chave ou segredo foi gravado no repositório.

## O que foi implementado

### 0001 — Login: limite, atraso progressivo, senha limitada e tempo comparável

- Login agora usa verificação assíncrona de `scrypt` com custo/limites explícitos (`src/lib/senha.js`) e limite de senha de 128 caracteres, validado no cadastro e no login com erro de campo em português.
- Falhas de login são controladas no servidor por hash de e-mail e hash de IP confiável (`src/services/loginLimite.js`), com janela configurável, atraso progressivo e bloqueio temporário (padrão: 5 tentativas em 10 minutos, bloqueio de 60 segundos com progressão e `Retry-After`).
- E-mail inexistente executa derivação falsa com o mesmo custo para reduzir diferença de tempo entre usuário desconhecido e senha errada.
- Novas variáveis configuráveis: `LOGIN_MAX_TENTATIVAS`, `LOGIN_JANELA_MINUTOS`, `LOGIN_BLOQUEIO_SEGUNDOS`, `LOGIN_ATRASO_BASE_MS`.
- `scripts/criar-dono.js` também respeita o máximo de 128 caracteres.

### 0003 — Chat: limite por identidade estável, resposta direta preservada e logs limitados

- O limite do chat deixou de depender apenas do cookie CSRF reciclável: o hash do visitante no servidor combina a identidade da sessão (usuário logado ou anônimo) com o IP do cliente (`ipDoCliente` em `src/lib/http.js`), usando `TRUST_PROXY=1` somente quando houver proxy confiável. `X-Forwarded-For` não é confiado sem essa opção.
- A checagem do limite foi colocada antes do trabalho caro de contexto/modelo; o contexto do cliente é limitado antes do processamento dos arrays.
- Respostas diretas da base continuam funcionando quando o limite de modelo é atingido, sem chamar o provedor e sem texto de bastidor; perguntas que precisam do modelo continuam recebendo o limite normal.
- `chat_logs` agora tem retenção configurável (`CHAT_RETENCAO_LOGS_DIAS`, padrão 30 dias, respeitando a janela ativa do limite) e teto de 5000 registros, com índice em `criado_em`. Novas variáveis também estão em `.env.example`.

### 0005 — Cookies, headers, cache e sessão

- `cookieSeguro` passa a ser automático em produção: com `NODE_ENV=production` ou `SITE_URL` HTTPS os cookies saem com `Secure`; `COOKIE_SEGURO=1` força e `COOKIE_SEGURO=0` permite desenvolvimento local via HTTP.
- CSRF e flash agora são preguiçosos: páginas HTML continuam recebendo o cookie necessário para formulários, mas respostas públicas sem formulário (`/faq.json`, `/api/faq`, `/api/v1/faq`, estáticos, sitemap, robots e capas SVG) não definem `Set-Cookie`.
- Respostas Markdown da API usam `Cache-Control: no-store` e `Vary: Accept`; a negociação JSON de `/faq` envia `Vary: Accept`.
- Foi adicionado `Strict-Transport-Security: max-age=31536000; includeSubDomains` e `object-src 'none'` à CSP, preservando `img-src`/`style-src`/`script-src`/`frame-src` necessários para imagens, compartilhamento, chat e vídeos. A limpeza de sessões expiradas também é executada no boot e no temporizador periódico do servidor (`src/server.js`).

### 0008 — Segredos e implantação

- No primeiro boot, a senha gerada do dono nunca é impressa no stdout: ela é gravada em arquivo com permissão `0600` (ou o caminho definido em `DONO_SENHA_ARQUIVO`), e `DONO_SENHA` pode ser informada pelo ambiente para nem gerar arquivo. O log mostra apenas o caminho do arquivo.
- Foram adicionados `.env.example` (somente nomes/variáveis obrigatórias ou relevantes, sem valores), `docs/DEPLOYMENT.md` com checklist operacional e link no `README.md`.
- `.gitignore` continua ignorando `.env` e arquivos de banco, com exceção explícita apenas para `.env.example`. Nenhum segredo real foi encontrado nos arquivos versionados.

## Decisões registradas

- `docs/decisions/2026-12-23-seguranca-ab041.md`

## Testes executados

- `npm test` — **198 testes, 198 passando, 0 falhas** (suite completa, incluindo os novos testes de regressão da AB-041).
- `npm run test:browser` — **OK** em desktop e celular, temas claro e escuro: login, painel, chat, artigos, links, compartilhamento, FAQ, moderação e contato continuam funcionando com os novos headers/CSP.
- Regressões cobertas em `tests/ab041-seguranca-propostas.test.js`:
  - bloqueio de login, atraso/espera, liberação após o prazo, `Retry-After`, senha acima do limite e hash assíncrono;
  - limite do chat sobrevivendo à rotação do cookie CSRF e a novo cliente no mesmo IP, resposta direta mantida no limite, `X-Forwarded-For` não confiável sem proxy e limpeza de logs antigos;
  - `Secure`/`HttpOnly`/`SameSite=Lax` em produção, ausência de cookie CSRF em rotas públicas, HSTS/CSP e `no-store` no Markdown da API;
  - primeiro boot sem senha no stdout, arquivo de senha `0600`, `.env.example` sem valores e documentação operacional.
- Ajustes intencionais em testes anteriores de limite do chat que perguntavam diretamente à base no limite; agora usam pergunta que depende do modelo para testar o bloqueio, enquanto a resposta direta no limite ficou coberta na AB-041.

## Fora de escopo

- Propostas 0002, 0004, 0006, 0007 e 0009 permanecem apenas propostas.
- Não houve publicação em produção nem alteração de VPS, DNS, Caddy, Hostinger, `.env` real ou chaves de produção.
