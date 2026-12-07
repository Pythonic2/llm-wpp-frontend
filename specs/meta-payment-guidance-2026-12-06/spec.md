# Orientação sobre pagamento da Meta no cadastro do WhatsApp — 06/12/2026

## Objetivo

Explicar de forma destacada, antes de abrir o Embedded Signup, que a oferta de pagamento exibida pela Meta pode ser pulada para concluir a conexão e que eventuais cobranças por mensagens da API são separadas da assinatura Gest Tech. Qualificar a promessa de teste sem cartão na página pública.

## Escopo e cenários

- Administrador que abre Números do WhatsApp vê a orientação antes da confirmação dos riscos e do botão de conexão.
- Na etapa final da Meta, pode selecionar “Pular e concluir a configuração” sem esperar uma cobrança pela conexão.
- A página do teste grátis informa que “sem cartão” se refere ao Gest Tech e que a Meta pode exigir pagamento separado para envios cobrados.
- Usuário sem permissão de gestão não recebe uma instrução de conexão que não pode executar.

## Critérios de aceitação e matriz

| Critério | Verificação |
| --- | --- |
| Aviso destacado e legível em desktop e celular | Revisão do JSX/CSS e build do frontend |
| Texto reproduz o botão da Meta e não promete envio ilimitado grátis | Revisão contra a tela da Meta e a documentação de preços vigente |
| Teste gratuito distingue cobrança Gest Tech da Meta | Teste de renderização da landing page |
| Fluxo de conexão e permissões preservados | Testes existentes do App e Embedded Signup |
| Sem alteração de contrato, segredo ou banco | Revisão de diff e estado de migrations |

## Plano de publicação e recuperação

Publicar somente a imagem do frontend após teste, lint e build. Antes da publicação, confirmar saúde do PostgreSQL/Neon, migrations, backup recuperável, digests e Compose atuais das stacks. Fixar o novo digest do frontend e validar interface pública e container. Se a atualização falhar, restaurar o digest e Compose anteriores do frontend; não alterar banco nem backend.
