# Deploy do botão de instalação em 15/12/2026

A stack front-saas executa a revisão `e7298c58baacbfcf6cb9d857f64d84f4106a3b98` com a imagem ARM64 `ghcr.io/pythonic2/llm-wpp-frontend@sha256:362556961bfaa735ddbae36482e0dd3a34677c7118b7d23edfcb402501e0e4c6`. PostgreSQL e Redis responderam e a verificação de migrations passou. A stack saas permaneceu na revisão `de5c33478716d8ea2588caf6e39aca0db49301d8`.

Passaram 83 testes, build e ESLint, além do teste do diálogo em Chrome com iPhone emulado e desktop. Em produção, as rotas de Dashboard, Pedidos e API responderam HTTP 200. O manifesto, o service worker e os ícones também responderam HTTP 200. O JavaScript público contém o botão e as instruções de instalação.

O backup privado de 53 tabelas foi lido integralmente. Arquivo `/home/pi/gesttech-pwa-release-20261215.wKVepO/pre-pwa-install.dump` com SHA-256 `500216cd59e8fddae78239a4d691f52fe24ce93d94ef723f3a00c60ef12b7216`. Para reverter o frontend, reaplicar `/home/pi/gesttech-pwa-release-20261215.wKVepO/front-saas.before.yml` com o digest `sha256:ba8e37a077dadbbeab8246558fd9b6accf98440c5c18421f9f4490b8f3ce33a6` e alinhar o Compose versionado e o cache do Portainer.
