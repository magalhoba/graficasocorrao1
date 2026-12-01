# Gráfica do Socorrão 1

Sistema de solicitações de impressos do Hospital Municipal Djalma Marques. Cada setor abre pedidos e consulta o andamento por protocolo. A gráfica gerencia a fila, informa a previsão e registra a entrega. O catálogo inicial reúne 362 nomes extraídos dos registros da gráfica e 88 setores. Os nomes legados ainda podem incluir variações a validar com a equipe.

## Teste local

É necessário Python 3.11 ou mais recente. Execute a partir da raiz do projeto.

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

Na Vercel, o `main.py` expõe um app Flask que repassa todas as requisições para `app:application`. O roteamento fica só em `app.py`, então novas rotas funcionam localmente e na Vercel sem outra alteração. Para validar esse caminho, instale o Flask e rode `python3 test_main.py`. O `python3 smoke_test.py` testa `app.py` diretamente.

1. Na Vercel, importe o repositório `magalhoba/graficasocorrao1` da branch `main`, usando a raiz do projeto.
2. Conecte um banco PostgreSQL ao projeto. Uma opção é a integração Neon na aba **Storage**. Use uma URL de conexão com pool, quando disponível. A aplicação aceita `DATABASE_URL` ou `POSTGRES_URL`.
3. Defina `GRAFICA_SENHA_EQUIPE` nas variáveis de ambiente do projeto. Essa senha permite o acesso inicial do usuário `administrador`, que cadastra as contas individuais da equipe.
4. Faça o deploy ou o redeploy depois de salvar as variáveis. O primeiro acesso à API inicializa a tabela de pedidos no PostgreSQL.

Teste um pedido fictício de ponta a ponta e confirme que ele continua acessível após um novo deploy. Use um banco separado caso habilite o ambiente de Preview. A hospedagem inicia um banco novo. Se já houver pedidos reais no SQLite local, importe-os antes de começar a trabalhar no novo endereço.

## SQLite e instalação na rede local

A aplicação cria `dados/grafica.sqlite3` na inicialização. Defina `GRAFICA_DB` para escolher um caminho persistente no servidor. O arquivo do banco e os segredos ficam fora do Git.

Para uso na rede do hospital, inicialize o banco com `python app.py --init-only` e configure um servidor WSGI para servir `app:application` por HTTPS na intranet. O servidor embutido é para teste local. Configure a senha da equipe no ambiente do serviço e inclua o banco nas rotinas de backup do servidor. Os pedidos do protótipo HTML anterior ficam no navegador em que foram criados e precisam de migração caso sejam registros que devam ser preservados.

## Contas e acompanhamento

As sessões individuais duram oito horas e são encerradas pelo botão Encerrar acesso. Cada atualização registra a identidade da conta autenticada. O botão Confirmar recebimento grava o responsável e a data antes de liberar as mudanças de etapa. Pedidos antigos exibem o histórico já existente e podem receber a confirmação da equipe.

Na fila, a equipe pode adicionar impressos ao catálogo compartilhado. Os impressos iniciais continuam disponíveis. Novas contas são cadastradas pelo administrador, com senhas de pelo menos dez caracteres armazenadas por hash PBKDF2.
