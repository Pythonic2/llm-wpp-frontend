# Publicação do dashboard em 14/12/2026

A stack `front-saas` executa a revisão `82e018a2b651405800125001adda3f5f6b4f5241` com imagem ARM64 `ghcr.io/pythonic2/llm-wpp-frontend@sha256:ba8e37a077dadbbeab8246558fd9b6accf98440c5c18421f9f4490b8f3ce33a6`. A stack `saas` mantém o backend validado da revisão `de5c33478716d8ea2588caf6e39aca0db49301d8`, com a migration `0043` aplicada e nenhuma pendência.

Passaram 82 testes de frontend, build Vite e ESLint nos arquivos alterados. O dashboard foi validado em Chrome com dados fictícios, e as rotas públicas do dashboard, Pedidos, API, manifesto, service worker e ícones responderam HTTP 200. O HTML avulso de referência permanece no workspace.

O backup privado de 53 tabelas foi lido integralmente. O arquivo está em `/home/pi/gesttech-dashboard-release-20261214.OC1Q1T/pre-dashboard.dump` e o SHA-256 é `c1b0aa2061a70f598566ac9a1a8577577d0f9f42161fb88c6c64409c376597f7`. Para reverter o frontend, usar `/home/pi/gesttech-dashboard-release-20261214.OC1Q1T/front-saas.before.yml`, com o digest anterior `sha256:689bd1452ef2e055972e991bced0a33e5510a08bd3e67e4c90f8a491435f7c2b`, e alinhar o Compose versionado e o cache do Portainer. A atualização não exigiu mudança no schema.
