from flask import Flask, Response, request

from app import application

app = Flask(__name__, static_folder=None)


@app.get("/")
@app.get("/api/queue")
@app.get("/api/health")
@app.post("/api/orders")
@app.post("/api/consult")
@app.post("/api/orders/<protocolo>/status")
def executar_aplicacao(**_):
    return Response.from_app(application, request.environ)
