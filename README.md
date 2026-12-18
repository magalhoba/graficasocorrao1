# Gráfica do Socorrão 1

Sistema de solicitações de impressos do Hospital Municipal Djalma Marques. Cada setor abre pedidos e consulta o andamento por protocolo. A gráfica gerencia a fila (Enviado → Recebido → Em produção → Pronto → Entregue, com botões diretos no card para avançar cada etapa), informa a previsão, define, ao colocar o pedido em produção, quantas unidades de cada impresso vai imprimir (igual ou menor que o solicitado, por exemplo por falta de papel) e registra a entrega. O sistema oferece 88 setores. O catálogo oficial em produção foi implantado com 131 impressos em dezembro de 2026; a equipe pode atualizar essa lista. Uma instalação SQLite nova usa a lista histórica de 362 nomes como base para teste. Essa diferença não indica que o catálogo em produção mudou.

## Teste local

É necessário Python 3.12 ou mais recente. Execute a partir da raiz do projeto.

No PowerShell:

```powershell
$env:GRAFICA_SENHA_EQUIPE = Read-Host "Defina a senha da equipe da gráfica" -MaskInput
python app.py
```

No Bash:

```bash
read -rs -p "Defina a senha da equipe da gráfica: " GRAFICA_SENHA_EQUIPE
export GRAFICA_SENHA_EQUIPE
python3 app.py
```

Abra http://127.0.0.1:8080. Em **Fila da gráfica**, entre com o usuário `administrador` e a senha definida no servidor. Cadastre os integrantes com nome, usuário e senha individual na área da equipe.

## Vercel com PostgreSQL

Na Vercel, o `main.py` expõe um app Flask que repassa todas as requisições para `app:application`. O roteamento fica só em `app.py`, então novas rotas funcionam localmente e na Vercel sem outra alteração. Os testes cobrem o app Flask e a entrada WSGI direta. Rode `python3 -m pytest -q` com as dependências do projeto e `pytest` instalados. A CI usa SQLite temporário e PostgreSQL 17 descartável, sem segredos de produção e sem enviar notificações reais. A suíte PostgreSQL é ignorada fora da CI se `GRAFICA_TEST_PG_PORT` não estiver definida.

1. Na Vercel, importe o repositório `magalhoba/graficasocorrao1` da branch `main`, usando a raiz do projeto.
2. Conecte um banco PostgreSQL ao projeto. Uma opção é a integração Neon na aba **Storage**. Use uma URL de conexão com pool, quando disponível. A aplicação aceita `DATABASE_URL` ou `POSTGRES_URL`.
3. Defina `GRAFICA_SENHA_EQUIPE` nas variáveis de ambiente do projeto. Essa senha permite o acesso inicial do usuário `administrador`, que cadastra as contas individuais da equipe. Ela deixa de funcionar assim que existir uma conta individual com perfil Administrador ativa.
4. Faça o deploy ou o redeploy depois de salvar as variáveis. O primeiro acesso à API inicializa a tabela de pedidos no PostgreSQL.

Antes de publicar, valide um pedido fictício de ponta a ponta em uma prévia conectada a um banco de teste separado. Nunca aponte a prévia para o banco de produção. Uma implantação reutiliza o banco indicado pela URL; não cria um banco separado por si só.

## SQLite e instalação na rede local

A aplicação cria `dados/grafica.sqlite3` na inicialização. Defina `GRAFICA_DB` para escolher um caminho persistente no servidor. O arquivo do banco e os segredos ficam fora do Git.

Para uso na rede do hospital, inicialize o banco com `python app.py --init-only` e configure um servidor WSGI para servir `app:application` por HTTPS na intranet. O servidor embutido é para teste local. Configure a senha da equipe no ambiente do serviço e inclua o banco nas rotinas de backup do servidor. Os pedidos do protótipo HTML anterior ficam no navegador em que foram criados e precisam de migração caso sejam registros que devam ser preservados.

## Contas e acompanhamento

As sessões individuais duram oito horas e são encerradas pelo botão Encerrar acesso. Cada atualização registra a identidade da conta autenticada. O botão Confirmar recebimento grava o responsável e a data antes de liberar as mudanças de etapa. Pedidos antigos exibem o histórico já existente e podem receber a confirmação da equipe.

Em **Ajustes**, administradores e integrantes com a permissão de gerenciar o catálogo podem editar ou apagar impressos; o sistema também permite que a equipe adicione impressos. Os nomes são normalizados em caixa alta. Os pedidos já emitidos guardam o texto original, por isso editar ou apagar um item do catálogo não muda o histórico.

O catálogo é persistido no banco. A instalação SQLite começa com `catalogo_base.py`; a migração de produção na Vercel usa o catálogo conferido em `catalogo_oficial_20261216.py` quando a lista legada confere, preservando uma cópia da anterior. Depois da inicialização, um item apagado não volta sozinho. Mantenha as migrações históricas enquanto forem necessárias para instalações e atualizações antigas.

O administrador cadastra as contas individuais. Novas senhas ou trocas aceitam de 6 a 10 caracteres, usando letras, números ou ambos, sem espaços ou símbolos. As senhas usam hash PBKDF2; as senhas já existentes não são alteradas. O campo opcional **Nome abreviado** aparece nos novos registros do histórico; o histórico anterior não é reescrito.

## Segurança do acesso

- **Senha geral só no início.** O usuário `administrador` com a senha `GRAFICA_SENHA_EQUIPE` serve apenas para a primeira configuração. Ao cadastrar a primeira conta individual com perfil Administrador, esse acesso é desativado e a sessão aberta com ele é encerrada. Se nenhum administrador individual ficar ativo, a senha geral volta a valer.
- **Recuperação.** Se todos os administradores perderem o acesso, defina `GRAFICA_LIBERAR_ACESSO_INICIAL=1` no servidor, faça o redeploy, entre como `administrador`, ajuste as contas e remova a variável em seguida.
- **Limite de tentativas.** Cinco senhas erradas para o mesmo usuário em 15 minutos bloqueiam esse usuário por 15 minutos. Vinte erros vindos do mesmo endereço de rede bloqueiam esse endereço pelo mesmo tempo. Um administrador pode liberar o bloqueio de um integrante clicando em Reativar ou trocando a senha dele.
- **Gestão da equipe.** Em Ajustes, o administrador vê os integrantes, troca a senha de qualquer um e desativa ou reativa contas. Trocar a senha ou desativar encerra na hora as sessões abertas da pessoa. Ninguém pode desativar a própria conta.

## App instalável e notificações push

O sistema funciona como app (PWA): no Android e no computador aparece a opção **Instalar app**; no iPhone e no iPad, use Compartilhar → **Adicionar à Tela de Início**. O app abre com o ícone do Socorrão I, sem a barra do navegador.

As notificações chegam mesmo com o app ou o navegador fechado (Web Push, gratuito, pelos serviços de push do próprio navegador):

- **Equipe da gráfica:** em Ajustes, toque em **Ativar notificações**. O aparelho passa a receber aviso de cada pedido novo. Contas desativadas deixam de receber. O botão **Desligar avisos neste aparelho** encerra os avisos só naquele aparelho.
- **Setores:** depois de registrar ou consultar um pedido, toque em **Avisar-me**. O aparelho recebe aviso quando a gráfica confirma o recebimento, muda a etapa, pede ajuste ou altera a previsão. Depois da entrega o protocolo deixa de ser acompanhado.
- **iPhone e iPad:** as notificações só funcionam com o app adicionado à Tela de Início (iOS 16.4 ou mais recente).

Não é preciso configurar nada na Vercel: o par de chaves VAPID é criado no primeiro uso e guardado no banco (tabela `configuracao`). Opcionalmente, `GRAFICA_VAPID_PRIVADA` fixa a chave e `GRAFICA_VAPID_CONTATO` (por exemplo `mailto:grafica@hospital.gov.br`) define o contato enviado aos serviços de push. `python3 test_push.py` testa a cifragem (exemplo oficial da RFC 8291) e o fluxo completo com um serviço de push simulado.

## PDF enviado pelo setor

Na nova solicitação, o setor pode marcar "Se quiser enviar o arquivo em PDF para a gráfica, clique aqui" e anexar um PDF de até 3 MB (para impressos que não estão no catálogo). O arquivo fica no próprio banco, na tabela `arquivos` (`BYTEA` no PostgreSQL), porque o disco da Vercel é temporário e a Vercel aceita no máximo 4,5 MB por requisição. A consulta pública mostra só o nome do arquivo; a equipe recebe na fila um link assinado (válido por 12 horas e renovado a cada atualização da fila) para abrir o PDF numa nova aba. `python3 test_pdf.py` testa envio, limites e o link.


## Fila e migração opcional

A tela consulta 25 pedidos por página, com filtros e ordenação preservados. Pedidos entregues continuam no histórico e os relatórios mantêm o formato existente. A proteção contra excesso de pedidos e PDFs usa contadores em uma tabela separada: [limites e configuração](LIMITES_PEDIDOS.md).

Na implantação online da Vercel, a inicialização do PostgreSQL aplica uma vez a migração aditiva da fila. Ela cria e preenche campos auxiliares de setor, etapa, data e urgência e registra a conclusão após conferir a contagem dos pedidos. O conteúdo original dos pedidos continua em JSON. A fila usa os índices para a consulta de entregas e os contadores por período. A consulta geral por material ainda examina os registros relevantes em lotes e os relatórios mantêm o formato existente.

Os scripts em `migrations/` também documentam a operação manual. SQLite e prévias não aplicam a migração automaticamente. Antes de uma instalação nova com volume grande, confira o tempo de execução em uma cópia e reserve uma janela para o preenchimento e a criação dos índices.
