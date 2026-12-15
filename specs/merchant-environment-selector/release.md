# Deploy do seletor em 15/12/2026

A revisão `675b5b4b093a23b1273841cc7abb2ade3d382904` roda em front-saas com a imagem `ghcr.io/pythonic2/llm-wpp-frontend@sha256:57a6e7ff0807a26cca77fb606b15607dac24e5585d1c3c3da9dd5a3b2f0278cd`. Passaram 84 testes, build, ESLint e a verificação do seletor no Chrome em dois tamanhos de tela. A validação pública encontrou o seletor no bundle servido em produção.

O backup privado das 53 tabelas foi verificado em `/home/pi/gesttech-merchant-select-20261215.CNM1bL/pre-merchant-select.dump`. Para reverter o frontend, reaplicar `/home/pi/gesttech-merchant-select-20261215.CNM1bL/front-saas.before.yml` e sincronizar GitOps e Portainer.
