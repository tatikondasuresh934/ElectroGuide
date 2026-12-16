import os
import json
import sqlite3
from datetime import datetime
from pathlib import Path

from flask import Flask, render_template, request, jsonify, session
from dotenv import load_dotenv
from groq import Groq
from werkzeug.security import generate_password_hash, check_password_hash
import re

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
DATABASE_DIR = BASE_DIR / "database"
DATABASE_DIR.mkdir(exist_ok=True)
DB_PATH = DATABASE_DIR / "electroguide.db"
ORDERS_JSON = DATABASE_DIR / "orders.json"

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
    static_url_path="/static",
)
app.secret_key = os.getenv("FLASK_SECRET_KEY", "change-this-development-secret")

api_key = os.getenv("GROQ_API_KEY")
model = os.getenv("GROQ_MODEL")
client = Groq(api_key=api_key) if api_key else None

# Demo catalogue. Prices are illustrative, not live supplier quotes.
CATALOG = [
    {"id":"arduino-uno","name":"Arduino Uno R3","category":"Controller","price":650,"stock":20,
     "description":"ATmega328P development board for learning and prototyping.",
     "specs":"5 V logic • 14 digital I/O • 6 analog inputs",
     "image":"https://scccltd.com/cdn/shop/files/arduino-uno-r3-development-board-main.jpg?v=1772707678&width=1946",
     "fallback":"⌘"},
    {"id":"esp32","name":"ESP32 DevKit","category":"Controller","price":450,"stock":20,
     "description":"Wi-Fi and Bluetooth microcontroller development board.",
     "specs":"3.3 V logic • Wi-Fi • Bluetooth LE",
     "image":"https://static.ticimax.cloud/cdn-cgi/image/width%3D0%2Cquality%3D85/75519/uploads/urunresimleri/buyuk/esp32-wifi-bluetooth-gelistirme-karti--73-5a4.jpg",
     "fallback":"▦"},
    {"id":"hc-sr04","name":"HC-SR04 Ultrasonic Sensor","category":"Sensor","price":90,"stock":30,
     "description":"Measures distance using ultrasonic sound waves.",
     "specs":"Typical range 2–400 cm • 5 V module",
     "image":"https://rapidroboticsaustralia.com/cdn/shop/files/HC-SR04Module_3083482b-663a-4f32-b909-4c2e60898439.jpg?v=1726877831&width=2000",
     "fallback":"◉"},
    {"id":"soil-sensor","name":"Soil Moisture Sensor","category":"Sensor","price":75,"stock":30,
     "description":"Detects relative soil moisture for irrigation projects.",
     "specs":"Analog output • Module supply depends on model",
     "image":"https://images.tcdn.com.br/img/img_prod/751846/sensor_umidade_do_solo_com_sonda_resistente_a_corrosao_2803_1_8251b1dcbfd54577cb116fdc4ca15d44_20240418034132.jpg",
     "fallback":"♧"},
    {"id":"relay","name":"1-Channel Relay Module","category":"Driver","price":85,"stock":25,
     "description":"Allows a low-voltage controller to switch a separate load circuit.",
     "specs":"Check coil voltage and contact ratings before use",
     "image":"https://cdn.awsli.com.br/800x800/2746/2746452/produto/313707419/82ffc4c240b64eabae96ec45fe719e18-cxiwq8vxo3.jpg",
     "fallback":"⏚"},
    {"id":"pump","name":"Mini DC Water Pump","category":"Actuator","price":180,"stock":15,
     "description":"Small DC pump for low-voltage water-flow demonstrations.",
     "specs":"Match supply voltage and current to the pump datasheet",
     "image":"https://www.flyrobo.in/image/cache/wp/gj/dc-3v-4.5v-5v-6v-3w-mini-water-pump/dc-3v-4.5v-5v-6v-3w-mini-water-pump1-600x600.webp",
     "fallback":"↗"},
    {"id":"dht11","name":"DHT11 Sensor Module","category":"Sensor","price":110,"stock":25,
     "description":"Basic digital temperature and humidity sensor module.",
     "specs":"Digital output • Limited accuracy and range",
     "image":"https://europe1.discourse-cdn.com/arduino/original/4X/4/f/7/4f7cf07b82d26f196fbf5a4c7ff6125d8cd7bd3f.jpeg",
     "fallback":"℃"},
    {"id":"breadboard","name":"830-Point Breadboard","category":"Prototyping","price":120,"stock":20,
     "description":"Reusable solderless board for prototyping circuits.",
     "specs":"830 tie points • Use suitable jumper wires",
     "image":"https://zaitronics.com.au/cdn/shop/files/1-10PCS-Breadboard-830-Point-Solderless-PCB-Bread-Board-MB-102-MB102-Test-Develop-200-jacks_jpg_e58edd49-e770-4313-a80c-af96131c85cc.webp?v=1717154905&width=1000",
     "fallback":"▤"},
    {"id":"jumper-wires","name":"Male-to-Male Jumper Wires","category":"Prototyping","price":60,"stock":40,
     "description":"Colour-coded jumper wires for breadboard and module connections.",
     "specs":"40-pin ribbon • Check connector type before ordering",
     "image":"https://percdn.com/f/933850/cDhtVUpHVTArYkI4Tm53Z0hzOXBiZlJlYmNFPQ/p/40pin-20cm-erkek-erkek-jumper-kablo-96892977-sw800sh800.png",
     "fallback":"⌁"}
]

PROJECTS = {
    "automatic water level controller": {
        "description": "Automatically monitors tank level and controls a suitable water pump.",
        "components": [
            {"name":"Arduino Uno R3","quantity":1,"purpose":"Reads the sensor and controls the system."},
            {"name":"HC-SR04 Ultrasonic Sensor","quantity":1,"purpose":"Measures the distance to the water surface."},
            {"name":"1-Channel Relay Module","quantity":1,"purpose":"Switches a compatible pump circuit."},
            {"name":"Mini DC Water Pump","quantity":1,"purpose":"Moves water into the tank."},
            {"name":"Jumper Wires","quantity":1,"purpose":"Connects low-voltage circuit modules."}
        ]
    },
    "smart irrigation system": {
        "description": "Automatically waters plants based on soil moisture readings.",
        "components": [
            {"name":"ESP32 DevKit","quantity":1,"purpose":"Reads the sensor and controls irrigation."},
            {"name":"Soil Moisture Sensor","quantity":1,"purpose":"Measures relative soil moisture."},
            {"name":"1-Channel Relay Module","quantity":1,"purpose":"Switches the pump using a suitable driver circuit."},
            {"name":"Mini DC Water Pump","quantity":1,"purpose":"Supplies water to plants."},
            {"name":"Breadboard","quantity":1,"purpose":"Supports low-voltage prototyping."}
        ]
    },
    "home automation system": {
        "description": "Uses a microcontroller to control demonstration loads and connected devices.",
        "components": [
            {"name":"ESP32 DevKit","quantity":1,"purpose":"Main controller with wireless connectivity."},
            {"name":"1-Channel Relay Module","quantity":2,"purpose":"Switches compatible isolated loads."},
            {"name":"Breadboard","quantity":1,"purpose":"Supports prototype wiring."},
            {"name":"Jumper Wires","quantity":1,"purpose":"Connects the modules."}
        ]
    }
}

def db_connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with db_connect() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS searches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            project_name TEXT NOT NULL,
            created_at TEXT NOT NULL
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            email TEXT NOT NULL,
            address TEXT NOT NULL,
            items_json TEXT NOT NULL,
            total REAL NOT NULL,
            created_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Demo order received'
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS circuits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            project_name TEXT NOT NULL DEFAULT '',
            design_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        )""")
    if not ORDERS_JSON.exists():
        ORDERS_JSON.write_text("[]", encoding="utf-8")

@app.route("/")
def home():
    return render_template("index.html")

@app.get("/api/auth/status")
def auth_status():
    if session.get("user_id"):
        return jsonify({"authenticated": True, "user": {"name": session.get("user_name"), "email": session.get("user_email")}})
    return jsonify({"authenticated": False})

@app.post("/api/auth/register")
def auth_register():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if len(name) < 2 or len(name) > 80:
        return jsonify({"error": "Enter a name between 2 and 80 characters."}), 400
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email) or len(email) > 254:
        return jsonify({"error": "Enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must contain at least 8 characters."}), 400
    try:
        with db_connect() as conn:
            cur = conn.execute("INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (name, email, generate_password_hash(password), datetime.now().astimezone().isoformat(timespec="seconds")))
            user_id = cur.lastrowid
    except sqlite3.IntegrityError:
        return jsonify({"error": "An account with this email already exists. Please sign in."}), 409
    session.clear()
    session.update({"user_id": user_id, "user_name": name, "user_email": email})
    return jsonify({"message": "Account created.", "user": {"name": name, "email": email}}), 201

@app.post("/api/auth/login")
def auth_login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    with db_connect() as conn:
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Email or password is incorrect."}), 401
    session.clear()
    session.update({"user_id": user["id"], "user_name": user["name"], "user_email": user["email"]})
    return jsonify({"message": "Welcome back.", "user": {"name": user["name"], "email": user["email"]}})

@app.post("/api/auth/logout")
def auth_logout():
    session.clear()
    return jsonify({"message": "Signed out."})

@app.get("/api/catalog")
def catalog():
    return jsonify({"products": CATALOG})


@app.post("/api/search-project")
def search_project():
    data = request.get_json(silent=True) or {}
    project_name = str(data.get("project_name", "")).strip()

    if not project_name:
        return jsonify({"error": "Please enter a project or device name."}), 400

    # Use predefined projects when available.
    project = PROJECTS.get(project_name.lower())

    if project:
        with db_connect() as conn:
            conn.execute(
                "INSERT INTO searches (project_name, created_at) VALUES (?, ?)",
                (
                    project_name,
                    datetime.now().astimezone().isoformat(timespec="seconds")
                )
            )

        return jsonify({
            "project_name": project_name,
            "purpose": project["description"],
            "working_principle": project["description"],
            "working_steps": [],
            "description": project["description"],
            "components": project["components"],
            "safety_notes": [],
            "source": "catalogue"
        })

    # Generate a detailed guide for other projects and devices.
    if not client or not model:
        return jsonify({
            "error": "Configure GROQ_API_KEY and GROQ_MODEL in your .env file."
        }), 503

    system_prompt = """
You are ElectroGuide AI, an electronics and technology teacher.

The user may search for an electronics project or a device,
such as an FPV drone, computer, robot, Arduino project,
IoT system, power supply or other electronic equipment.

Return ONLY valid JSON with this exact structure:

{
  "purpose": "Explain why this project or device exists.",
  "working_principle": "Explain the main technical principle.",
  "working_steps": [
    "Step 1 explanation",
    "Step 2 explanation"
  ],
  "components": [
    {
      "name": "Component name",
      "quantity": 1,
      "category": "Controller, Sensor, Power, etc.",
      "purpose": "Why this component is needed.",
      "working": "How this component works in this system."
    }
  ],
  "safety_notes": [
    "Important safety instruction"
  ]
}

Rules:
- Explain in simple language for engineering students.
- Give a realistic component list.
- Include the major components needed for the device or project.
- Explain the purpose and working of each component separately.
- Do not invent exact specifications or ratings.
- For computers, include relevant internal hardware.
- For drones, include flight controller, motors, ESCs,
  propellers, battery, receiver and other relevant parts.
- For beginner projects, prefer low-voltage components.
- Warn about mains voltage, high-current batteries and
  rotating machinery where relevant.
- Do not claim that an unverified design is safe.
- Return valid JSON only. Do not use Markdown fences.
"""

    try:
        result = client.chat.completions.create(
            model=model,
            temperature=0.2,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {
                    "role": "user",
                    "content": f"Create a detailed learning guide for: {project_name}"
                }
            ]
        )

        parsed = json.loads(result.choices[0].message.content)

        if not isinstance(parsed.get("components"), list):
            raise ValueError("Invalid component list")

        with db_connect() as conn:
            conn.execute(
                "INSERT INTO searches (project_name, created_at) VALUES (?, ?)",
                (
                    project_name,
                    datetime.now().astimezone().isoformat(timespec="seconds")
                )
            )

        return jsonify({
            "project_name": project_name,
            "purpose": parsed.get("purpose", ""),
            "working_principle": parsed.get("working_principle", ""),
            "working_steps": parsed.get("working_steps", []),
            "description": parsed.get("purpose", ""),
            "components": parsed["components"],
            "safety_notes": parsed.get("safety_notes", []),
            "source": "ai"
        })

    except Exception:
        app.logger.exception("Project guide generation failed")
        return jsonify({
            "error": "Could not generate the guide. Check your Groq configuration."
        }), 500


@app.post("/api/circuit-guide")
def circuit_guide():
    data = request.get_json(silent=True) or {}
    project_name = str(data.get("project_name", "")).strip()[:160]
    components = data.get("components", [])
    if not project_name or not isinstance(components, list) or not components:
        return jsonify({"error": "Project name and component list are required."}), 400
    if not client or not model:
        return jsonify({"error": "AI wiring guidance requires GROQ_API_KEY and GROQ_MODEL in .env."}), 503
    safe_components = []
    for item in components[:40]:
        if isinstance(item, dict):
            safe_components.append({
                "name": str(item.get("name", "Component"))[:120],
                "purpose": str(item.get("purpose", ""))[:300]
            })
    prompt = f"""Create a beginner-friendly proposed placement and wiring guide for this electronics project: {project_name}.
Components: {json.dumps(safe_components, ensure_ascii=False)}
Return ONLY JSON with keys placement_steps (array of strings), wiring_steps (array of objects with from_component, from_pin, to_component, to_pin, wire_color, explanation), and warnings (array of strings).
Rules: Do not guess exact board pin compatibility or electrical ratings. If the exact board/module variant is unknown, say the pinout must be checked against its datasheet and describe the connection conceptually. Never suggest connecting mains voltage. Treat relay load wiring, pumps, motors, batteries and power supplies cautiously. Mark the entire plan as proposed and unverified. Prefer low-voltage logic-side connections only. Do not claim a circuit is safe or simulated."""
    try:
        result = client.chat.completions.create(
            model=model, temperature=0.2,
            messages=[
                {"role": "system", "content": "You are a careful electronics tutor. Return valid JSON only. Never invent pin details when the hardware variant is uncertain."},
                {"role": "user", "content": prompt}
            ]
        )
        parsed = json.loads(result.choices[0].message.content)
        return jsonify({
            "placement_steps": parsed.get("placement_steps", []),
            "wiring_steps": parsed.get("wiring_steps", []),
            "warnings": parsed.get("warnings", []),
            "verification_note": "AI-generated proposal only. Verify every pin, voltage, current and connection against the exact component datasheets before powering the circuit."
        })
    except Exception:
        app.logger.exception("Circuit guide generation failed")
        return jsonify({"error": "Could not generate wiring guidance. Check the Groq configuration and try again."}), 500

@app.post("/api/chat")
def chat():
    data = request.get_json(silent=True) or {}
    question = str(data.get("question","")).strip()
    project_name = str(data.get("project_name","General Electronics")).strip()
    if not question:
        return jsonify({"error":"Please enter a question."}), 400
    if not client or not model:
        return jsonify({"error":"Groq API is not configured. Check your .env file."}), 503
    try:
        result = client.chat.completions.create(
            model=model, temperature=0.35,
            messages=[
                {"role":"system","content":f"""You are ElectroGuide AI, a friendly electronics and embedded-systems tutor.
Current project: {project_name}

Write answers in clean GitHub-Flavored Markdown. Always:
- Start with a concise descriptive heading.
- Use short paragraphs and meaningful subheadings.
- Use numbered steps for procedures.
- Use Markdown tables for pin mappings, comparisons, and component lists.
- Use fenced code blocks with the correct language for code.
- Explain technical terms simply.
- Include a short 'Important safety note' when relevant.
- Avoid raw pipe-separated text; create valid Markdown tables with header and separator rows.
- Do not use excessive emojis. Be accurate and mention when datasheet verification is needed."""},
                {"role":"user","content":question}
            ])
        return jsonify({"answer":result.choices[0].message.content})
    except Exception:
        app.logger.exception("Chat request failed")
        return jsonify({"error":"AI assistant is temporarily unavailable. Check the server log."}), 500


@app.get("/api/circuits")
def list_circuits():
    with db_connect() as conn:
        rows = conn.execute(
            "SELECT id, name, project_name, created_at, updated_at FROM circuits ORDER BY updated_at DESC"
        ).fetchall()
    return jsonify({"circuits": [dict(row) for row in rows]})


@app.post("/api/circuits")
def save_circuit():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "Untitled circuit")).strip()[:120] or "Untitled circuit"
    project_name = str(data.get("project_name", "")).strip()[:160]
    design = data.get("design")
    if not isinstance(design, dict):
        return jsonify({"error": "Circuit design data is missing or invalid."}), 400
    components = design.get("components", [])
    wires = design.get("wires", [])
    if not isinstance(components, list) or not isinstance(wires, list):
        return jsonify({"error": "Components and wires must be lists."}), 400
    if len(components) > 100 or len(wires) > 300:
        return jsonify({"error": "This design exceeds the demo workspace limits."}), 400
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    design_json = json.dumps(design, ensure_ascii=False)
    circuit_id = data.get("id")
    with db_connect() as conn:
        if circuit_id:
            cur = conn.execute(
                "UPDATE circuits SET name=?, project_name=?, design_json=?, updated_at=? WHERE id=?",
                (name, project_name, design_json, now, circuit_id)
            )
            if cur.rowcount == 0:
                return jsonify({"error": "Saved circuit was not found."}), 404
            saved_id = int(circuit_id)
        else:
            cur = conn.execute(
                "INSERT INTO circuits (name, project_name, design_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                (name, project_name, design_json, now, now)
            )
            saved_id = cur.lastrowid
    return jsonify({"message": "Circuit saved.", "id": saved_id, "name": name, "updated_at": now}), 201


@app.get("/api/circuits/<int:circuit_id>")
def get_circuit(circuit_id):
    with db_connect() as conn:
        row = conn.execute("SELECT * FROM circuits WHERE id=?", (circuit_id,)).fetchone()
    if not row:
        return jsonify({"error": "Saved circuit was not found."}), 404
    return jsonify({"id": row["id"], "name": row["name"], "project_name": row["project_name"],
                    "design": json.loads(row["design_json"]), "updated_at": row["updated_at"]})

@app.post("/api/place-order")
def place_order():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name","")).strip()
    phone = str(data.get("phone","")).strip()
    email = str(data.get("email","")).strip()
    address = str(data.get("address","")).strip()
    items = data.get("items", [])

    if not all([name, phone, email, address]) or not isinstance(items, list) or not items:
        return jsonify({"error":"Enter all customer details and add at least one product."}), 400
    if len(name) > 120 or len(phone) > 30 or len(email) > 254 or len(address) > 1000:
        return jsonify({"error":"One or more fields are too long."}), 400

    product_map = {p["id"]:p for p in CATALOG}
    clean_items = []
    total = 0.0
    for item in items:
        product = product_map.get(str(item.get("id","")))
        try:
            quantity = int(item.get("quantity", 0))
        except (TypeError, ValueError):
            quantity = 0
        if not product or quantity < 1 or quantity > 99:
            return jsonify({"error":"Invalid product or quantity in cart."}), 400
        clean_items.append({"id":product["id"], "name":product["name"],
                            "unit_price":product["price"], "quantity":quantity})
        total += product["price"] * quantity

    created_at = datetime.now().astimezone().isoformat(timespec="seconds")
    with db_connect() as conn:
        cur = conn.execute("""INSERT INTO orders
            (customer_name, phone, email, address, items_json, total, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (name, phone, email, address, json.dumps(clean_items), total, created_at))
        order_id = cur.lastrowid

    record = {"order_id":order_id, "customer_name":name, "phone":phone, "email":email,
              "address":address, "items":clean_items, "total":total,
              "created_at":created_at, "status":"Demo order received"}
    try:
        existing = json.loads(ORDERS_JSON.read_text(encoding="utf-8"))
        if not isinstance(existing, list):
            existing = []
    except (OSError, json.JSONDecodeError):
        existing = []
    existing.append(record)
    ORDERS_JSON.write_text(json.dumps(existing, indent=2, ensure_ascii=False), encoding="utf-8")

    return jsonify({"message":"Demo order saved successfully.", "order_id":order_id,
                    "created_at":created_at, "total":total}), 201

if __name__ == "__main__":
    init_db()
    app.run(debug=True)
