from flask import Flask, Response, request

from app import application

app = Flask(__name__, static_folder=None)


@app.post("/api/login")
@app.post("/api/logout")
@app.post("/api/users")
@app.get("/api/users")
@app.post("/api/users/<login>")
@app.get("/api/reports")
@app.get("/api/catalog")
@app.post("/api/catalog")
@app.get("/")
@app.get("/api/queue")
@app.get("/api/health")
@app.post("/api/orders")
@app.post("/api/consult")
@app.post("/api/orders/<protocolo>/status")
def executar_aplicacao(**_):
    return Response.from_app(application, request.environ)
