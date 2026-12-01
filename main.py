"""Ponto de entrada Flask para a Vercel.

Todas as requisições são repassadas para a aplicação WSGI de app.py, que
decide o roteamento. Assim, novas rotas criadas em app.py funcionam na Vercel
sem precisar ser listadas aqui.
"""

from flask import Flask, Response, request

from app import application

METODOS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]

app = Flask(__name__, static_folder=None)
app.url_map.strict_slashes = False


@app.route("/", defaults={"caminho": ""}, methods=METODOS, provide_automatic_options=False)
@app.route("/<path:caminho>", methods=METODOS, provide_automatic_options=False)
def executar_aplicacao(caminho):
    return Response.from_app(application, request.environ)
