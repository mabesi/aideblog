# Decisões — AB-043 (2026-12-24)

- **Aviso do chat:** o painel exibe linha discreta informando apoio de inteligência artificial e pedindo para não colar senhas, chaves ou dados pessoais.
- **Redação de pergunta sem resposta:** a redação básica acontece antes de guardar, substituindo por `[removido]` e-mails, telefones, tokens/chaves conhecidos e valores após rótulos sensíveis; a pergunta original segue apenas para gerar a resposta na requisição.
- **Marcador da base:** `/faq.json` expõe `versao` como SHA-256 da base publicada (categorias e grupos/perguntas publicados), independente do `site` exibido; o ETag continua derivado do corpo. A verificação periódica e o refresh manual ficam no lado do AideHandle.
- **Teto diário:** `CHAT_TETO_DIARIO` (padrão 500) limita globalmente respostas que usam o modelo por dia UTC, sem contar respostas diretas da base. No teto, tenta-se a base; sem resposta direta, o visitante recebe fallback público com links para FAQ e Contato, sem mencionar limite/modelo/provedor, e um alerta interno é gravado em `chat_alertas` com log `teto_diario` em `chat_logs`. O contador reinicia no dia seguinte.
- **Página de tema do FAQ:** o cabeçalho de categoria (título, descrição e total) foi removido; permanece o breadcrumb `.faq-migalha` com fonte 16px e as perguntas agrupadas por subcategoria.
- **Home:** artigos em destaque não aparecem nas Publicações Recentes nem no card lateral Recentes, e a grade não os reintroduz.
- **Sem produção:** nenhuma publicação ou ação em VPS, DNS, Caddy ou Hostinger foi feita.
