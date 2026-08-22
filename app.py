from pathlib import Path
import os
import sqlite3
from base64 import b64encode
from io import BytesIO
from datetime import datetime
from xml.sax.saxutils import escape
from functools import wraps

import numpy as np
import tensorflow as tf
from flask import Flask, jsonify, render_template, request, send_file, session
from werkzeug.security import generate_password_hash, check_password_hash
from PIL import Image
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from conjunctiva import extract_pink_conjunctiva, has_detectable_eye

ROOT = Path(__file__).resolve().parent
MODEL_PATH = ROOT / "best_resnet50_finetuned.keras"
IMAGE_SIZE = (224, 224)
MAX_UPLOAD_BYTES = 12 * 1024 * 1024

app = Flask(__name__, static_folder="static", template_folder="templates")
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
app.secret_key = "clearsight-secret-key-1234"

try:
    model = tf.keras.models.load_model(MODEL_PATH, compile=False)
except Exception as e:
    print(f"Warning: Could not load model ({e}). Using a mock model for testing.")
    model = None


def get_db():
    conn = sqlite3.connect(ROOT / "anemia_data.db")
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    with get_db() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL)")
        conn.execute("CREATE TABLE IF NOT EXISTS patients (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, age INTEGER)")
        conn.execute("""CREATE TABLE IF NOT EXISTS screenings (
            id INTEGER PRIMARY KEY AUTOINCREMENT, 
            user_id INTEGER, patient_id INTEGER, timestamp TEXT,
            probability REAL, anemia_detected BOOLEAN, trust_score INTEGER,
            quality_usable BOOLEAN DEFAULT 1, quality_issues TEXT DEFAULT '', crop_preview TEXT,
            FOREIGN KEY(user_id) REFERENCES users(id),
            FOREIGN KEY(patient_id) REFERENCES patients(id))""")
        conn.commit()

init_db()

def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({"error": "Unauthorized"}), 401
        return f(*args, **kwargs)
    return decorated_function


def image_quality(image: Image.Image, check_framing: bool = True) -> dict:
    rgb = image.convert("RGB")
    width, height = rgb.size
    luminance = np.asarray(rgb.convert("L"), dtype=np.float32)
    mean_light = float(luminance.mean())
    contrast = float(luminance.std())
    blur_score = float(np.var(np.diff(luminance, axis=0)))
    issues = []

    if mean_light < 55:
        issues.append("lighting too dark")
    elif mean_light > 220:
        issues.append("lighting overexposed")
    if contrast < 18:
        issues.append("lighting has too little contrast")
    if blur_score < 85:
        issues.append("photo is not sharp enough")
    if min(width, height) < 180:
        issues.append("image resolution is too low")
    if check_framing:
        ratio = width / height if height else 0
        if ratio < 0.3 or ratio > 3.2:
            issues.append("angle or framing is not suitable")

    return {
        "usable": not issues,
        "issues": issues,
        "lighting": round(min(100, max(0, mean_light / 2.2)), 1),
        "sharpness": round(min(100, max(0, blur_score / 4)), 1),
        "dimensions": {"width": width, "height": height},
    }


def predict(image: Image.Image) -> float:
    if model is None:
        return 0.42 # Mock probability for testing UI without the real model
    resized = image.convert("RGB").resize(IMAGE_SIZE, Image.Resampling.LANCZOS)
    array = np.asarray(resized, dtype=np.float32)
    probability = float(model.predict(array[None, ...], verbose=0)[0][0])
    return max(0.0, min(1.0, probability))


def image_data_url(image: Image.Image) -> str:
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=88)
    encoded = b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"


@app.get("/")
def index():
    return render_template("index.html")

@app.post("/api/register")
def register():
    data = request.json
    if not data or not data.get("username") or not data.get("password"):
        return jsonify({"error": "Missing username or password"}), 400
    try:
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("INSERT INTO users (username, password_hash) VALUES (?, ?)", 
                           (data["username"], generate_password_hash(data["password"])))
            conn.commit()
            session['user_id'] = cursor.lastrowid
            session['username'] = data["username"]
        return jsonify({"status": "success"})
    except sqlite3.IntegrityError:
        return jsonify({"error": "Username already exists"}), 409

@app.post("/api/login")
def login():
    data = request.json
    if not data or not data.get("username") or not data.get("password"):
        return jsonify({"error": "Missing username or password"}), 400
    
    with get_db() as conn:
        user = conn.execute("SELECT * FROM users WHERE username = ?", (data["username"],)).fetchone()
    
    if user and check_password_hash(user["password_hash"], data["password"]):
        session['user_id'] = user['id']
        session['username'] = user['username']
        return jsonify({"status": "success", "username": user["username"]})
    return jsonify({"error": "Invalid credentials"}), 401

@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify({"status": "success"})

@app.get("/api/auth/me")
def me():
    if 'user_id' in session:
        return jsonify({"user_id": session['user_id'], "username": session['username']})
    return jsonify({"error": "Unauthorized"}), 401

@app.post("/api/analyze")
@login_required
def analyze():
    upload = request.files.get("image")
    input_source = request.form.get("input_source", "manual upload")
    patient_name = request.form.get("patient_name", "").strip()
    patient_age_value = request.form.get("patient_age", "").strip()
    consent = request.form.get("consent", "false") == "true"
    if input_source not in {"camera", "manual upload"}:
        input_source = "manual upload"
    if not consent:
        return jsonify({"error": "Data sharing consent is required."}), 400
    if upload is None or not upload.filename:
        return jsonify({"error": "Please take or choose an eye photo."}), 400
    if not patient_name:
        return jsonify({"error": "Please enter the patient's name before screening."}), 400
    patient_age = None
    if patient_age_value:
        try:
            patient_age = int(patient_age_value)
        except ValueError:
            return jsonify({"error": "Patient age must be a whole number."}), 400
        if not 0 <= patient_age <= 120:
            return jsonify({"error": "Patient age must be between 0 and 120."}), 400
    try:
        image = Image.open(upload.stream)
        image.load()
    except Exception:
        return jsonify({"error": "That file could not be read as an image."}), 400

    quality = image_quality(image)
    if not has_detectable_eye(image):
        return jsonify({
            "error": "No eye was detected. Please upload a clear photo showing an eye."
        }), 422

    extracted = extract_pink_conjunctiva(image)
    probability = predict(extracted.image)
    test_threshold = 0.65
    trust = max(0, min(100, round((1 - abs(probability - 0.5) * 0.35) * 100)))
    anemia_detected = probability < test_threshold
    needs_test = anemia_detected
    timestamp = datetime.now().isoformat()
    crop_preview = image_data_url(extracted.image)
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("INSERT INTO patients (name, age) VALUES (?, ?)", (patient_name, patient_age))
        patient_id = cursor.lastrowid
        cursor.execute("""INSERT INTO screenings
            (user_id, patient_id, timestamp, probability, anemia_detected, trust_score, quality_usable, quality_issues, crop_preview)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""", (session['user_id'], patient_id, timestamp, probability, anemia_detected, trust,
            quality["usable"], "; ".join(quality["issues"]), crop_preview))
        screening_id = cursor.lastrowid
        conn.commit()
    return jsonify({
        "status": "complete",
        "screening_id": screening_id,
        "patient_id": patient_id,
        "input_source": input_source,
        "probability": round(probability, 4),
        "anemia_likelihood": round(probability * 100, 1),
        "threshold": test_threshold,
        "anemia_detected": anemia_detected,
        "trust_score": trust,
        "needs_blood_test": needs_test,
        "quality": quality,
        "crop_box": extracted.box,
        "crop_method": extracted.method,
        "crop_preview": crop_preview,
        "message": (
            "This screen suggests getting a blood test and speaking with a clinician."
            if needs_test
            else "This screen does not strongly suggest anemia, but it cannot rule it out."
        ),
    })


@app.get("/api/reports")
@login_required
def get_patients():
    with get_db() as conn:
        records = conn.execute("""SELECT p.name, p.age, s.timestamp, s.anemia_detected,
            s.probability, s.id AS screening_id FROM patients p
            JOIN screenings s ON s.patient_id = p.id 
            WHERE s.user_id = ?
            ORDER BY s.timestamp DESC""", (session['user_id'],)).fetchall()
    return jsonify([dict(record) for record in records])


@app.get("/api/reports/<int:screening_id>")
@login_required
def get_report(screening_id):
    with get_db() as conn:
        report = conn.execute("""SELECT p.name, p.age, s.* FROM screenings s
            JOIN patients p ON p.id = s.patient_id WHERE s.id = ? AND s.user_id = ?""", (screening_id, session['user_id'])).fetchone()
    if not report:
        return jsonify({"error": "Report not found or unauthorized"}), 404
    return jsonify(dict(report))


@app.get("/api/reports/<int:screening_id>/download")
@login_required
def download_report(screening_id):
    with get_db() as conn:
        report = conn.execute("""SELECT p.name, p.age, s.* FROM screenings s
            JOIN patients p ON p.id = s.patient_id WHERE s.id = ? AND s.user_id = ?""", (screening_id, session['user_id'])).fetchone()
    if not report:
        return jsonify({"error": "Report not found or unauthorized"}), 404

    flagged = bool(report["anemia_detected"])
    likelihood = round(report["probability"] * 100, 1)
    status_color = colors.HexColor("#9c3f2c" if flagged else "#39745a")
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="ReportTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=22, leading=26, textColor=colors.HexColor("#193b38")))
    styles.add(ParagraphStyle(name="Label", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.HexColor("#73817b")))
    styles.add(ParagraphStyle(name="Body", parent=styles["Normal"], fontName="Helvetica", fontSize=10, leading=14, textColor=colors.HexColor("#344b46")))
    styles.add(ParagraphStyle(name="Status", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=13, textColor=status_color))
    buffer = BytesIO()
    document = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm, title=f"ClearSight report {screening_id}")
    story = [Paragraph("CLEARSIGHT", styles["Label"]), Spacer(1, 3 * mm), Paragraph("Anemia screening report", styles["ReportTitle"]), Paragraph(f"Report ID: CS-{screening_id:06d}    Generated: {datetime.now().strftime('%d %b %Y, %H:%M')}", styles["Label"]), Spacer(1, 8 * mm)]
    patient = Table([[Paragraph("PATIENT", styles["Label"]), Paragraph("SCREENED", styles["Label"])], [Paragraph(f"<b>{escape(str(report['name']))}</b><br/>Age: {report['age'] or 'Not provided'}", styles["Body"]), Paragraph(datetime.fromisoformat(report["timestamp"]).strftime("%d %b %Y, %H:%M"), styles["Body"])]], colWidths=[88 * mm, 88 * mm])
    patient.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f1f5f0")), ("BOX", (0, 0), (-1, -1), .6, colors.HexColor("#d9d6cc")), ("INNERGRID", (0, 0), (-1, -1), .4, colors.HexColor("#d9d6cc")), ("PADDING", (0, 0), (-1, -1), 10)]))
    story += [patient, Spacer(1, 8 * mm), Paragraph("FOLLOW-UP RECOMMENDED" if flagged else "NO STRONG SIGNAL", styles["Status"]), Paragraph("This screening result is an indicator for follow-up, not a diagnosis.", styles["Body"]), Spacer(1, 4 * mm)]
    metrics = Table([[Paragraph("ANEMIA LIKELIHOOD", styles["Label"]), Paragraph("MODEL TRUST", styles["Label"]), Paragraph("BLOOD TEST", styles["Label"])], [Paragraph(f"<b>{likelihood}%</b>", styles["ReportTitle"]), Paragraph(f"<b>{report['trust_score']}/100</b>", styles["ReportTitle"]), Paragraph("Recommended" if flagged else "Discuss if concerned", styles["Body"])]], colWidths=[59 * mm, 59 * mm, 58 * mm])
    metrics.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#fffaf4")), ("BOX", (0, 0), (-1, -1), .8, status_color), ("PADDING", (0, 0), (-1, -1), 10)]))
    story += [metrics, Spacer(1, 8 * mm), Paragraph("IMAGE QUALITY", styles["Label"]), Paragraph("Suitable for analysis." if report["quality_usable"] else escape(report["quality_issues"]), styles["Body"]), Spacer(1, 8 * mm), Paragraph("RECOMMENDED NEXT STEP", styles["Label"]), Paragraph("Arrange a clinical review and confirm with a blood test. Do not use this screening to start, stop, or change treatment.", styles["Body"]), Spacer(1, 16 * mm)]
    signoff = Table([[Paragraph("Clinician notes", styles["Label"])], ["\n\n"], [Paragraph("Clinician name / signature: ____________________________________    Date: __________________", styles["Body"])]], colWidths=[176 * mm], rowHeights=[8 * mm, 22 * mm, 10 * mm])
    signoff.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), .6, colors.HexColor("#d9d6cc")), ("LINEBELOW", (0, 1), (-1, 1), .4, colors.HexColor("#d9d6cc")), ("PADDING", (0, 0), (-1, -1), 8)]))
    story += [signoff, Spacer(1, 10 * mm), Paragraph("Important: ClearSight is a screening aid and cannot diagnose anemia or replace professional medical advice. Interpret results with symptoms, history, examination, and laboratory testing.", styles["Label"])]
    document.build(story)
    buffer.seek(0)
    return send_file(buffer, mimetype="application/pdf", as_attachment=True, download_name=f"clearsight-report-{screening_id}.pdf")

@app.post("/api/reports/<int:screening_id>/chat")
@login_required
def chat_with_report(screening_id):
    data = request.json
    user_message = data.get("message")
    if not user_message:
        return jsonify({"error": "Message is required"}), 400

    with get_db() as conn:
        report = conn.execute("""SELECT p.name, p.age, s.* FROM screenings s
            JOIN patients p ON p.id = s.patient_id WHERE s.id = ? AND s.user_id = ?""", (screening_id, session['user_id'])).fetchone()
    
    if not report:
        return jsonify({"error": "Report not found or unauthorized"}), 404

    try:
        from groq import Groq
        # Use environment variable to avoid GitHub secret scanning blocks
        api_key = os.environ.get("GROQ_API_KEY")
        if not api_key:
            return jsonify({"error": "Chatbot is temporarily disabled. (Missing API Key)"}), 503
            
        client = Groq(api_key=api_key)
        
        likelihood = round(report["probability"] * 100, 1)
        flagged = bool(report["anemia_detected"])
        age_str = f"{report['age']} years old" if report['age'] else "Unknown age"
        
        system_prompt = f"""You are a helpful, empathetic medical AI assistant embedded in the 'ClearSight' Anemia Screening app. 
You are currently talking to or about a patient named {report['name']} ({age_str}).
Their recent conjunctiva (eye) screening results:
- Anemia Likelihood: {likelihood}%
- Status: {'Follow-up Recommended (Flagged)' if flagged else 'No strong signal (Clear)'}
- Model Trust Score: {report['trust_score']}/100

Guidelines:
1. Always remind them that you are an AI assistant and this app is a screening tool, not a diagnostic tool.
2. If the likelihood is high, gently suggest seeing a doctor for a blood test (CBC).
3. Answer their questions regarding anemia, diet (iron-rich foods), symptoms, or next steps clearly and concisely.
4. Keep your responses short (under 3-4 paragraphs) and easy to read. Do not use complex medical jargon without explaining it.
"""

        completion = client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message}
            ],
            temperature=0.5,
            max_tokens=1024,
        )
        
        response_text = completion.choices[0].message.content
        return jsonify({"response": response_text})

    except Exception as e:
        print("Chat Error:", e)
        return jsonify({"error": "Failed to generate response. Please try again."}), 500


@app.errorhandler(413)
def too_large(_error):
    return jsonify({"error": "Please choose an image smaller than 12 MB."}), 413


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
