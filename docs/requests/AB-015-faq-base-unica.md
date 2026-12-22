# AB-015 — FAQ como base única do blog e do AideHandle

Decisão de Plínio em 22/12/2026: uma base de FAQ só, editada num lugar só, servindo ao blog e ao AideHandle.

- Cada pergunta ganha marcação de destino: blog, AideHandle ou ambos. Edição continua no painel do blog.
- Classificação inicial do conteúdo atual:
  - Ambos: grupo A plataforma inteiro e, de Assistentes no dia a dia, loja e atendimento humano.
  - Só blog: grupo O blog inteiro, "O que posso aprender aqui?" e "Como acompanho as novidades do blog?".
  - Ambos com destino adaptado por site: "Como falo com a equipe?" e "Onde encontro as regras de privacidade e uso?" — a resposta indica o destino do site que está exibindo.
- Rota pública de leitura do FAQ publicado, em JSON, com grupos, perguntas, respostas, ordem e destino, para o AideHandle exibir a página de FAQ e alimentar o chat dele. Só conteúdo publicado, sem dado de usuário.
- Chat do blog passa a usar só itens do blog ou de ambos.
- Cache amigável: ETag ou equivalente, para o consumidor guardar a última cópia.

Registrar em docs/changes/ com os testes executados.
