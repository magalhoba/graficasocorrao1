## Limites de pedidos e PDFs

A janela de uma hora é compartilhada entre instâncias no banco. Uma solicitação
recusada recebe HTTP 429 e o tempo para reenvio em `Retry-After`. A cota de
tentativas de pedido inclui corpos inválidos; a cota de PDFs só conta anexos
aceitos. A cota de PDF não impede o envio de pedidos sem anexo. O limite de 3 MB
por PDF não mudou.

| Variável de ambiente | Padrão por hora |
| --- | ---: |
| `GRAFICA_LIMITE_PEDIDOS_IP` | 80 tentativas por endereço |
| `GRAFICA_LIMITE_PEDIDOS_TOTAL` | 400 tentativas no sistema |
| `GRAFICA_LIMITE_PDFS_IP` | 35 PDFs por endereço |
| `GRAFICA_LIMITE_PDFS_TOTAL` | 120 PDFs no sistema |

Endereços IPv6 são agrupados por rede /64 para a cota. Usuários de uma rede do
hospital com IP público compartilhado usam a mesma cota por endereço; ajuste
os limites caso a operação real exija. Fora da Vercel, o servidor considera
apenas o endereço de conexão: se o servidor estiver atrás de um proxy interno,
confirme quantos computadores serão agrupados antes de usar os padrões. A cota
não identifica pessoas nem elimina todo abuso distribuído. Este controle não
substitui políticas de retenção dos PDFs ou proteção contra tráfego volumétrico.
