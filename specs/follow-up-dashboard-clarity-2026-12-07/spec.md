# Clareza entre retornos manuais e automação — 07/12/2026

## Diagnóstico

O cartão “Follow-ups pendentes” lista oportunidades quentes ou mornas com prazo de retorno vencido. Ele não é a fila da rotina automática. A rotina automática considera apenas leads mornos, consentimento registrado, número ativo com IA habilitada, sem atendimento humano em andamento e janela de 20 a 23 horas após a última mensagem recebida, no expediente de 9h a 18h de Brasília. O agendador e o worker foram verificados em produção; nenhuma tentativa foi criada para o caso relatado. Não incluir identificadores ou conteúdo do contato nesta especificação.

## Objetivo e cenários

- Na visão geral, identificar a lista de oportunidades como tarefa manual da equipe.
- Nas configurações e na confirmação de ativação, apresentar os requisitos reais da automação e deixar claro que ativar a regra não garante envio a cada lead.
- Preservar o comportamento de envio, consentimento, limites, dados e permissões.

## Critérios e matriz

| Critério | Verificação |
| --- | --- |
| Visão geral diferencia retornos manuais da retomada automática | Teste de renderização do painel |
| Configuração informa critérios e horário sem prometer disparo a lead quente | Revisão de JSX e build |
| Nenhuma alteração de envio, autorização, API ou banco | Revisão do diff e testes pertinentes |
| Publicação isolada ao frontend com recuperação | Confirmar Neon, migrations, backup, digest ARM64 e Compose antes; conferir domínio e containers depois |

## Falhas e recuperação

Se o build ou verificação de produção falhar, não publicar. Se o frontend novo falhar após a troca, restaurar o Compose e digest anteriores da stack `front-saas`. Não disparar mensagens retroativas, alterar consentimentos ou ativar IA de números como parte desta correção de interface.
