from flask import Flask, request, jsonify, render_template
from datetime import datetime
import hashlib
import json

app = Flask(__name__)

# -------- Blockchain Core Classes -------- #
class Block:
    def __init__(self, index, timestamp, data, previous_hash):
        self.index = index
        self.timestamp = timestamp
        self.data = data
        self.previous_hash = previous_hash
        self.hash = self.calculate_hash()

    def calculate_hash(self):
        block_string = json.dumps({
            "index": self.index,
            "timestamp": self.timestamp,
            "data": self.data,
            "previous_hash": self.previous_hash
        }, sort_keys=True).encode()
        return hashlib.sha256(block_string).hexdigest()

class Blockchain:
    def __init__(self):
        self.chain = [self.create_genesis_block()]

    def create_genesis_block(self):
        return Block(0, str(datetime.now()), {"message": "Genesis Block"}, "0")

    def get_last_block(self):
        return self.chain[-1]

    def add_block(self, data):
        last_block = self.get_last_block()
        new_block = Block(len(self.chain), str(datetime.now()), data, last_block.hash)
        self.chain.append(new_block)

    def to_list(self):
        return [{
            "index": b.index,
            "timestamp": b.timestamp,
            "data": b.data,
            "hash": b.hash,
            "previous_hash": b.previous_hash
        } for b in self.chain]

# -------- Initialize Blockchains -------- #
aero_chain = Blockchain()
aircraft_chain = Blockchain()

# -------- Inject Sample Data -------- #
def seed_blockchains():
    # Données de test pour les pièces (avec champs lisibles)
    sample_parts = [
        {
            "Identifiant de la pièce": "P001",
            "Événement": "Maintenance préventive",
            "Date de l'évènement": "2025-07-25",
            "Technicien": "Greg",
            "Immatriculation de l’appareil": "F-HB001",
            "Numéro de série": "SN-0001",
            "Référence du bon de travail": "WO-001",
            "ID du personnel certifiant": "CS-001",
            "Compagnie MRO": "AirMRO",
            "Lieu (texte)": "Hangar 3",
            "Code aéroport (OACI)": "LFPG",
            "État": "OK",
            "Anomalie détectée ?": "false",
            "Lien vers document": ""
        },
        {
            "Identifiant de la pièce": "P002",
            "Événement": "Révision complète",
            "Date de l'évènement": "2025-07-25",  # même date
            "Technicien": "Martin",
            "Immatriculation de l’appareil": "F-HB002",
            "Numéro de série": "SN-0002",
            "Référence du bon de travail": "WO-002",
            "ID du personnel certifiant": "CS-002",
            "Compagnie MRO": "SkyTech",
            "Lieu (texte)": "Hangar 1",
            "Code aéroport (OACI)": "LFBO",
            "État": "À surveiller",
            "Anomalie détectée ?": "true",
            "Lien vers document": "http://example.com/doc002"
        }
    ]

    for part in sample_parts:
        aero_chain.add_block(part)

    # Données de test pour les appareils (avec noms lisibles + plus de champs)
    sample_aircrafts = [
        {
            "Type de l’appareil": "Airbus A320",
            "Immatriculation": "F-HB001",
            "Nom de la compagnie": "AirTest",
            "Événement": "Mise en service",
            "Date de l'évènement": "2022-06-01",
            "Pilote": "Jean Dupuis",
            "Aéroport de départ": "CDG",
            "Aéroport d'arrivée": "MRS",
            "Commentaires": "Premier vol en test"
        },
        {
            "Type de l’appareil": "Boeing 737",
            "Immatriculation": "F-HB001",
            "Nom de la compagnie": "TestFly",
            "Événement": "Vol commercial",
            "Date de l'évènement": "2025-07-25",  # même date que les pièces
            "Pilote": "Sarah Martin",
            "Aéroport de départ": "CDG",
            "Aéroport d'arrivée": "NCE",
            "Commentaires": "Vol inaugural post-maintenance"
        }
    ]

    for aircraft in sample_aircrafts:
        aircraft_chain.add_block(aircraft)

seed_blockchains()


# -------- Flask Web Interface -------- #
@app.route('/')
def index():
    return render_template('index.html', blocks=aero_chain.to_list(), aircrafts=aircraft_chain.to_list())

@app.route('/add_part', methods=['POST'])
def add_part():
    data = request.form.to_dict()

    # Validation des champs requis
    if not data.get("part_id") or not data.get("event") or not data.get("aircraft_registration") or not data.get("maintenance_date") or not data.get("technician"):
        return render_template(
            'index.html',
            blocks=aero_chain.to_list(),
            aircrafts=aircraft_chain.to_list(),
            message="Erreur : le formulaire de pièce est incomplet. Veuillez remplir tous les champs requis."
        )

    # Création de données avec intitulés lisibles
    normalized_data = {
        "Identifiant de la pièce": data.get("part_id"),
        "Événement": data.get("event"),
        "Date de l'évènement": data.get("maintenance_date"),
        "Technicien": data.get("technician"),
        "Immatriculation de l’appareil": data.get("aircraft_registration"),
        "Numéro de série": data.get("serial_number"),
        "Référence du bon de travail": data.get("work_order_ref"),
        "ID du personnel certifiant": data.get("certifying_staff_id"),
        "Compagnie MRO": data.get("mro_company"),
        "Lieu (texte)": data.get("location"),
        "Code aéroport (OACI)": data.get("location_code"),
        "État": data.get("status"),
        "Anomalie détectée ?": data.get("anomaly_detected"),
        "Lien vers document": data.get("document_link")
    }

    # Ajout à la blockchain
    aero_chain.add_block(normalized_data)

    return render_template(
        'index.html',
        blocks=aero_chain.to_list(),
        aircrafts=aircraft_chain.to_list(),
        message="Pièce ajoutée avec succès"
    )

@app.route('/add_aircraft', methods=['POST'])
def add_aircraft():
    data = request.form.to_dict()

    # Vérification des champs requis
    required_fields = ["aircraft_type", "aircraft_registration", "operator", "event_aircraft", "event_aircraft_date"]
    for field in required_fields:
        if not data.get(field):
            return render_template(
                'index.html',
                blocks=aero_chain.to_list(),
                aircrafts=aircraft_chain.to_list(),
                message=f"Erreur : le champ '{field}' est requis."
            )

    # Normalisation des noms (ex: on stocke tout dans des noms cohérents en interne)
    normalized_data = {
        "Type de l’appareil": data.get("aircraft_type"),
        "Immatriculation": data.get("aircraft_registration"),
        "Nom de la compagnie": data.get("operator"),
        "Événement": data.get("event_aircraft"),
        "Date de l'évènement": data.get("event_aircraft_date"),
        "Pilote": data.get("pilot"),
        "Aéroport de départ": data.get("airport_departure"),
        "Aéroport d'arrivée": data.get("airport_arrival"),
        "Commentaires": data.get("notes")
    }


    aircraft_chain.add_block(normalized_data)

    return render_template(
        'index.html',
        blocks=aero_chain.to_list(),
        aircrafts=aircraft_chain.to_list(),
        message="✅ Données de l'appareil ajoutées à la blockchain."
    )

@app.route('/search', methods=['GET'])
def search():
    raw_query = request.args.to_dict()
    alias_fields = {
        "aircraft_registration": ["aircraft_registration", "registration", "Immatriculation"],
        "maintenance_date": ["maintenance_date", "entry_into_service", "Date de l'évènement", "event_date"],
        "technician": ["technician", "Technicien"],
        "part_id": ["part_id", "Identifiant de la pièce"],
        "operator": ["operator", "Nom de la compagnie"]
    }
    normalized_query = {}

    for key, value in raw_query.items():
        if not value:
            continue
        aliases = alias_fields.get(key, [key])
        for alias in aliases:
            normalized_query[alias] = value

    def normalize_key(key):
        return key.strip().lower().replace(" ", "").replace("é", "e").replace("è", "e").replace("’", "'").replace("'", "")

    def match_block_data(data, query):
        if not isinstance(data, dict):
            return False
        normalized_data = {normalize_key(k): str(v).lower() for k, v in data.items()}
        for qkey, qvalue in query.items():
            nqkey = normalize_key(qkey)
            if nqkey in normalized_data and normalized_data[nqkey] == qvalue.lower():
                return True
        return False


    results_parts = [
        {
            "index": b.index,
            "timestamp": b.timestamp,
            "data": b.data,
            "hash": b.hash,
            "previous_hash": b.previous_hash
        }
        for b in aero_chain.chain if match_block_data(b.data, normalized_query)
    ]

    results_aircrafts = [
        {
            "index": b.index,
            "timestamp": b.timestamp,
            "data": b.data,
            "hash": b.hash,
            "previous_hash": b.previous_hash
        }
        for b in aircraft_chain.chain if match_block_data(b.data, normalized_query)
    ]

    message = "Résultats de la recherche ci-dessous :" if results_parts or results_aircrafts else "Aucun résultat trouvé."

    return render_template(
        'index.html',
        blocks=aero_chain.to_list(),
        aircrafts=aircraft_chain.to_list(),
        message=message,
        search_results_parts=results_parts,
        search_results_aircrafts=results_aircrafts
    )

@app.route('/api/chain', methods=['GET'])
def api_chain():
    return jsonify(aero_chain.to_list())

@app.route('/api/aircrafts', methods=['GET'])
def api_aircrafts():
    return jsonify(aircraft_chain.to_list())

# -------- Lancer l'application -------- #
if __name__ == '__main__':
    app.run(debug=False, host="0.0.0.0", port=10000)

