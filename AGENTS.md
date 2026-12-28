# Sistema da Gráfica | Socorrão 1

## Forma de trabalhar
- Responda em português do Brasil, com objetividade. Priorize economia de tokens e tempo.
- Parta da versão atual do repositório; examine o diff e apenas os arquivos envolvidos. Leia o README e documentação complementar em trechos relevantes à tarefa. Não refaça auditorias, pesquisas, builds, capturas ou testes sem necessidade.
- Faça somente o solicitado. Preserve funcionalidades, identidade visual, responsividade, dados e alterações de terceiros. Evite refatorações e novas dependências sem justificativa.
- Teste primeiro os cenários afetados, em ambiente isolado. Amplie a validação quando o risco exigir (autorização, banco, fluxo de pedidos, integração entre módulos). Mudanças somente em Markdown: confira o diff e links, sem suíte de aplicação.
- Nunca use dados, segredos, PDFs ou banco de produção em testes. Não envie notificações reais. Não altere ambientes, faça merge em main ou deploy sem autorização explícita. Prepare alterações em branch própria.
- Ao concluir, informe resumidamente alterações, validação feita (e não feita), riscos e situação da publicação.

## Mapa rápido
- Python 3.12+, Flask/WSGI: `app.py` (rotas, regras e banco), `main.py` (entrada Vercel).
- Interface: `index.html`, `assets/grafica.js`, `assets/grafica.css`. PWA: `sw.js`, `manifest.webmanifest`; avisos: `push.py`.
- SQLite local, PostgreSQL em produção; consulte `README.md`, `LIMITES_PEDIDOS.md`, `migrations/` e testes afetados. Para JS, use `node --check assets/grafica.js`; para Python, `python -m pytest -q` com seleção de testes conforme o risco.

## Regras que não podem regredir
- Setores solicitam e acompanham sem login; preservar isolamento da área interna, permissões no servidor, chave privada do chat e autorização de PDF/notas privadas.
- Confirmar recebimento antes de avançar etapas; preservar histórico, autoria, controle de versão, ordenação e entrega parcial. MAPA: folhas internas = capas × folhas por capa; não multiplicar novamente na produção.
- Preservar catálogo operacional, pedidos anteriores, migrações e indicadores (solicitado, planejado, produzido e entregue são conceitos distintos).
- O repositório é público: não incluir informações pessoais, clínicas, credenciais, chaves ou documentação interna sensível.
