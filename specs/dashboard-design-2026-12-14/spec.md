# Publicação do novo dashboard do Gest Tech

O dashboard usa o sistema visual validado pelo usuário e mantém os dados reais da empresa ativa. Os avisos de atendimento e as tentativas de retomada automática podem ser abertos nas respectivas conversas. Os indicadores de mensagens e atendimentos refletem os valores da API.

## Verificação

| Cenário | Resultado |
| --- | --- |
| Acesso ao dashboard autenticado | O painel abre com os números atuais da empresa e links para continuar o atendimento. |
| Falha de envio ou da IA | O contato e o tipo de falha aparecem com link para a conversa. |
| Tentativa de retomada automática | O painel mostra a entrega, resposta ou falha por contato. Ações manuais têm seção própria. |
| Instalação no celular | O dashboard oferece o prompt do navegador ou instruções do iOS. O manifesto aponta para ícones de 192 e 512 px. O service worker encaminha navegações à rede e não usa cache de sessão. |
| Publicação em produção | Frontend ARM64 validado por revisão e digest. Backend já contém a revisão local de pedidos e permanece ativo. PostgreSQL saudável, backup verificado, sem migrations pendentes e HTTP 200 no painel, em Pedidos e na API. |

Executar build e regressões do frontend, manter o último digest como ponto de reversão e atualizar o Compose em main e no Portainer.

Os tamanhos de ícone seguem os [critérios de instalação do Chrome](https://web.dev/articles/install-criteria).
