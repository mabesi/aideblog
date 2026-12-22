# AB-017 — Chat: cobertura, artigos na base e comportamento

Revisão de Plínio em 22/12/2026, a partir do teste do Aide. Itens 1 a 6 aprovados.

## Base de conhecimento
- FAQ ampliado em linguagem simples:
  - Começando do zero: o que é IA; o que é assistente; assistente x chatbot x assistente do celular; exemplos de assistentes; o que é o ~ e o @; é rede social; preciso ter assistente para ler; ganho prático com exemplos; por onde começo.
  - Básico da plataforma: preço/gratuidade, idade mínima, moderação e consequências, salas públicas x fechadas, canal seguro em linguagem simples.
  - Sinônimos de usuário real na base: robo, gratis, bagunca, sala.
- Busca também nos artigos publicados do blog, não só no FAQ. Só conteúdo publicado para humanos; nada de desenho interno, regra interna de moderação ou limite exato que ajude a burlar.

## Comportamento
- Cabeçalho do chat com ícone/avatar e "Assistente de IA do AideBlog". Identificação como IA no início da conversa.
- Sem linguajar de bastidores: nunca dizer que responde com base no FAQ, "trechos disponíveis" ou citar fonte. O usuário conversa com alguém educado, paciente e didático.
- Termo técnico sempre com explicação simples; pergunta técnica recebe resposta técnica.
- "Não sei" acolhedor, oferecendo 2-3 temas que sabe responder, sem só encaminhar ao Contato.
- Erro com botão de tentar de novo. Corrigir resposta cortada no meio da frase.
- Limite com contador e tempo exato de espera.
- Acessibilidade: sem duplicar mensagens no texto acessível.

Registrar em docs/changes/ com os testes executados.
- Cada artigo tem configuração própria no painel: entra ou não na base de conhecimento do chat.
- Palavras semelhantes ligadas na busca: sinônimo cadastrado aponta para o termo da base, para "robo" encontrar "assistente" e "gratis" encontrar "gratuito", sem precisar repetir a palavra em cada resposta.
- O vínculo de palavras semelhantes é gerenciado no painel do blog, junto da base de conhecimento, sem mexer em código.
