"""Lance l'application Flask en local, avec des données d'essai inventées.

Arguments : dossier de l'application, port, puis « --fige <secondes> » pour figer l'heure (captures :
l'heure entre dans chaque bloc et dans son hash) ou « --recharger » pour suivre les changements de code.
"""
import datetime as module_date
import json
import os
import socket
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
dossier, port = os.path.abspath(sys.argv[1]), int(sys.argv[2])

# Aucune connexion ne peut sortir de l'ordinateur.
_connecter = socket.socket.connect
_connecter_ex = socket.socket.connect_ex


def verifier(adresse):
    hote = adresse[0] if isinstance(adresse, tuple) else ""
    if hote and hote not in ("localhost", "::1") and not str(hote).startswith("127."):
        raise OSError(f"[verrou local] connexion refusée vers {hote}")


def connecter(self, adresse):
    verifier(adresse)
    return _connecter(self, adresse)


def connecter_ex(self, adresse):
    verifier(adresse)
    return _connecter_ex(self, adresse)


socket.socket.connect = connecter
socket.socket.connect_ex = connecter_ex

if "--fige" in sys.argv:
    instant = float(sys.argv[sys.argv.index("--fige") + 1])

    class DateFigee(module_date.datetime):
        @classmethod
        def now(cls, tz=None):
            return cls.fromtimestamp(instant, tz)

    module_date.datetime = DateFigee

sys.dont_write_bytecode = True
sys.path.insert(0, dossier)
os.chdir(dossier)
from main_script import app  # noqa: E402



@app.after_request
def fermer_navigateur(reponse):
    """Le navigateur aussi refuse tout appel de la page vers l'extérieur."""
    reponse.headers["Content-Security-Policy"] = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*; form-action 'self'"
    return reponse


# Les données passent par les formulaires de l'application : on n'y met que ce qu'elle sait écrire.
with open(os.path.join(ICI, "donnees.json"), encoding="utf-8") as f:
    donnees = json.load(f)
client = app.test_client()
for route in ("add_part", "add_aircraft"):
    for ligne in donnees[route]:
        reponse = client.post(f"/{route}", data=ligne)
        if reponse.status_code != 200 or "Erreur" in reponse.get_data(as_text=True):
            sys.exit(f"Donnée d'essai refusée par /{route} : {ligne}")

app.config["TEMPLATES_AUTO_RELOAD"] = True
app.run(debug=False, host="127.0.0.1", port=port, use_reloader="--recharger" in sys.argv)
