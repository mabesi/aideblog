# AB-029 — Chat em partes e sem resposta acolhedor

## Contexto

Decisão de Plínio em 23/12/2026, depois das baterias da Mei Lin e do Aide:

- A resposta “Não sei...” ficou grosseira.
- A resposta deve chegar em partes, como uma pessoa responderia: envia uma parte, aguarda cerca de 2 segundos, envia outra, aguarda, envia outra.

Exemplo aprovado:

> Desculpe, infelizmente ainda não tenho essa informação.
>
> Por acaso você não estava se referindo a termos, comentário ou fatura?
>
> Posso ajudar com temas como: Começando do zero, Básico...

## Objetivo

Revelar a resposta do chat em segmentos sequenciais, com indicador de digitando entre eles, e trocar o texto padrão de sem resposta pela frase aprovada, sem atrasar resposta curta e sem bloquear a conversa.

## Regras obrigatórias

1. Texto padrão de sem resposta começa exatamente com: `Desculpe, infelizmente ainda não tenho essa informação.`
2. Sugestão de termo, quando houver, é segmento separado: `Por acaso você não estava se referindo a X, Y ou Z?`
3. Temas que o assistente sabe responder são segmento separado, com links pelo nome quando houver.
4. Contato continua último recurso, em segmento separado e com link clicável pelo nome.
5. Resposta curta de um segmento só aparece de uma vez, sem espera artificial.
6. Resposta com vários segmentos revela um por vez, com espera entre 1,2 e 2 segundos, proporcional ao tamanho do segmento anterior, com teto para não cansar.
7. Entre segmentos, mostrar indicador discreto de digitando, identificado como assistente de IA, sem expor provedor, modelo ou bastidor.
8. Se a pessoa enviar outra pergunta durante a revelação, revelar o restante da resposta anterior na hora antes de processar a nova.
9. Se a pessoa rolar para cima para ler, não forçar rolagem para baixo a cada segmento; se estiver no fim, acompanhar suavemente.
10. Respeitar preferência de menos movimento do aparelho: nesse caso, revelar tudo de uma vez.
11. Erro de limite ou provedor não desabilita campo e botão de forma a bloquear pergunta de resposta direta na mesma conversa. Mensagem de erro acolhedora, sem “limite do provedor”, sem contagem regressiva exposta como bastidor e com botão de tentar de novo quando fizer sentido.
12. Acessibilidade: leitor de tela anuncia a resposta completa uma vez, sem repetir cada segmento como alerta separado; foco não é roubado durante a revelação.
13. Celular e desktop com o mesmo comportamento; widget fechado e reaberto mantém a conversa e não reinicia a revelação já concluída.

## Testes obrigatórios

1. Sem resposta com sugestão e temas revela três segmentos na ordem aprovada.
2. Resposta direta curta aparece de uma vez.
3. Nova pergunta durante a revelação completa a resposta anterior imediatamente.
4. Menos movimento revela tudo de uma vez.
5. Erro não bloqueia pergunta direta seguinte na mesma conversa.
6. Nenhum texto público contém “Não sei essa informação”, “limite do provedor”, provedor, modelo ou identificador interno.
7. Segmento revelado nunca corta frase ou palavra no meio; resposta truncada não chega ao visitante.
8. Teste de navegador em desktop e celular, temas claro e escuro.

Rodar a suíte completa e registrar o total de testes verdes no bloco de mudanças.

## Fora de escopo

- Não publicar em produção nem acessar VPS, DNS, Caddy ou Hostinger.
- Não alterar base de conteúdo; isso é o AB-028.
- Não alterar o pacote ragmotor; isso é o RM-006.
- Não mudar rotação de provedores nem cooldowns do AB-026/AB-027.

## Entrega

- Código e testes no repositório `mabesi/aideblog`.
- Registro em `docs/changes/AB-029-chat-em-partes.md`, com comportamento implementado e testes executados.
- Atualizar `docs/changes/README.md` se esse índice listar os blocos.
