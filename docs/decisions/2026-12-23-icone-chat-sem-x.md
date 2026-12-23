# Decisão do robô sem X e versionamento de estáticos — 23/12/2026

- **Sem selo X sobre o robô.** O SVG do botão do chat carrega só a carinha de robô; o estado aberto se distingue pelo gradiente laranja/escuro e pelos rótulos acessíveis, enquanto fechar continua no próprio botão e no “×” do cabeçalho do painel.
- **URL de CSS/JS versionada por hash de conteúdo.** `src/lib/estaticos.js` gera `?v=<12 hex do SHA-256>` para `styles.css`, `tema.js` e `app.js`; o layout usa essas URLs e o hash muda sozinho quando o arquivo muda, evitando HTML novo com CSS antigo em cache sem mudar o servidor estático.
