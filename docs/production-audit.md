# Auditoria de produção — TrackFoundry

Data: 16/12/2026

## Diagnóstico e correções

- A resolução do navegador usava um endpoint Cobalt público embutido, enquanto o backend lia variáveis de ambiente. Isso expunha a arquitetura a divergências e ignorava a chave do resolvedor. A interface agora usa somente a função de servidor.
- `MEDIA_RESOLVER_URL` é a variável canônica. `DIRECT_RESOLVER_URL` continua apenas como compatibilidade temporária e só é usada se a canônica estiver ausente. Ambas precisam ser HTTPS sem credenciais, query string ou fragmento.
- `MEDIA_RESOLVER_KEY` é transmitida apenas do servidor para o resolvedor como `Authorization: Api-Key`. Ela não é retornada por APIs, logs públicos nem enviada ao bundle.
- O resolvedor recebe `alwaysProxy: true`; a API de Atalhos aceita GET/POST, preserva o contrato `items[]`, CORS e a convenção `shortcut=1`.
- A API limita, por instância de Worker, 30 pedidos por minuto por `CF-Connecting-IP` (ou `X-Forwarded-For`). Para limite global persistente, configure Cloudflare WAF/Rate Limiting Rules.
- Downloads por proxy seguem restritos a CDNs conhecidas e a 15 MiB. Outros arquivos são redirecionados pela URL HTTPS que veio do resolvedor autorizado; o Worker não os busca.
- `GET /api/status` verifica apenas se o resolver está configurado e alcançável; não revela host, chaves ou detalhes internos.

## Variáveis do Cloudflare Pages

| Variável | Obrigatória | Uso |
| --- | --- | --- |
| `MEDIA_RESOLVER_URL` | Sim para download social | URL HTTPS do resolver autorizado. |
| `MEDIA_RESOLVER_KEY` | Conforme o resolver | Segredo do resolver; nunca `VITE_`. |
| `DIRECT_RESOLVER_URL` | Não | Legado; remova após migrar para `MEDIA_RESOLVER_URL`. |
| `VITE_IOS_SHORTCUT_URL` | Sim para botão de instalação | Link iCloud assinado e publicado pela Apple. |

## Dependência externa pendente

O repositório não inclui nem credenciais de um resolvedor de mídia autorizado. Para ativar downloads reais, o responsável deve operar ou contratar uma instância compatível, autorizar as plataformas desejadas e configurar os dois segredos acima no Cloudflare. Não use serviços públicos sem autorização.

## Validação real

Os testes automatizados cobrem contrato, CORS, configuração, erros, itens múltiplos e downloads proxy simulados. A extração contra plataformas reais permanece bloqueada até que haja um resolver autorizado configurado; não deve ser marcada como aprovada antes disso.
