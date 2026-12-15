# Botão de instalação do Gest Tech

O painel exibe **Instalar Gest Tech** ao lado de **Abrir atendimentos**, inclusive quando o navegador não emite o evento de instalação. O clique usa o prompt nativo disponível. Quando ele está indisponível, já foi usado ou falha, o painel mostra instruções para PC, Android e iPhone.

O aplicativo começa a ouvir o evento de instalação antes do carregamento da sessão para aproveitar prompts recebidos inicialmente. O evento nativo fica disponível para um único uso. O diálogo é acessível pelo teclado e fecha com Escape ou pelo botão de fechar.

| Cenário | Verificação |
| --- | --- |
| Navegador sem prompt, incluindo modo de emulação | Botão aparece e abre orientações para os três dispositivos. |
| Prompt chega antes de o dashboard montar | Clique abre o prompt nativo uma vez. |
| Prompt indisponível depois de consumido ou rejeitado | Botão permanece e orientações ficam acessíveis. |

Os passos seguem a documentação de [Chrome para computador](https://support.google.com/chrome/answer/9658361), [Chrome para Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=pt-BR) e [Safari no iPhone](https://support.apple.com/en-az/guide/iphone/iphea86e5236/27/ios/27). O evento de instalação é descrito na [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event).
