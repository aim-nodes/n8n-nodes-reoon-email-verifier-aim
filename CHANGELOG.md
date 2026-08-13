# Changelog

## 0.1.1

- Publicada pelo GitHub Actions via OIDC (npm Trusted Publishing), com
  attestation de provenance. Sem alterações no comportamento do node.

## 0.1.0

Primeira versão pública.

### Recursos

- **Email → Verify Single Email** — verificação individual nos modos Quick e
  Power (padrão), com timeout configurável.
- **Bulk Task → Create Bulk Task** — até 50.000 endereços únicos por tarefa,
  a partir dos itens de entrada ou de uma lista colada. Aplica trim, lowercase,
  remoção de vazios e deduplicação, e devolve `count_input`, `count_unique` e
  `count_sent` junto da resposta oficial.
- **Bulk Task → Get Bulk Result** — progresso e resultados, com saída como
  resposta completa ou um item por e-mail.
- **Account → Check Account Balance** — status da conta e créditos restantes.

### Notas de implementação

- A API Key fica somente na credential e nunca aparece na saída, em mensagens de
  erro ou em logs.
- A base URL é fixa no domínio oficial da Reoon; nenhum parâmetro do workflow
  pode redirecionar a chave para outro host.
- `key` é enviada no corpo JSON em `create-bulk-verification-task/` e na query
  string nos demais endpoints, conforme o contrato de cada um.
- `task_id` é enviado com underscore, seguindo a definição formal do endpoint.
- `results` é aceito tanto como array quanto como objeto indexado por e-mail.
