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

Abra http://127.0.0.1:8080. Em **Fila da gráfica**, use a senha definida no servidor.

## Vercel com PostgreSQL

1. Na Vercel, importe o repositório `magalhoba/graficasocorrao1` da branch `main`, usando a raiz do projeto.
2. Conecte um banco PostgreSQL ao projeto. Uma opção é a integração Neon na aba **Storage**. Use uma URL de conexão com pool, quando disponível. A aplicação aceita `DATABASE_URL` ou `POSTGRES_URL`.
3. Defina `GRAFICA_SENHA_EQUIPE` nas variáveis de ambiente do projeto. Essa senha libera a fila de produção.
4. Faça o deploy ou o redeploy depois de salvar as variáveis. O primeiro acesso à API inicializa a tabela de pedidos no PostgreSQL.

Teste um pedido fictício de ponta a ponta e confirme que ele continua acessível após um novo deploy. Use um banco separado caso habilite o ambiente de Preview. A hospedagem inicia um banco novo. Se já houver pedidos reais no SQLite local, importe-os antes de começar a trabalhar no novo endereço.

## SQLite e instalação na rede local

A aplicação cria `dados/grafica.sqlite3` na inicialização. Defina `GRAFICA_DB` para escolher um caminho persistente no servidor. O arquivo do banco e os segredos ficam fora do Git.

Para uso na rede do hospital, inicialize o banco com `python app.py --init-only` e configure um servidor WSGI para servir `app:application` por HTTPS na intranet. O servidor embutido é para teste local. Configure a senha da equipe no ambiente do serviço e inclua o banco nas rotinas de backup do servidor. Os pedidos do protótipo HTML anterior ficam no navegador em que foram criados e precisam de migração caso sejam registros que devam ser preservados.
