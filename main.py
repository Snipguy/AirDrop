import mimetypes
from flask import Flask, request, redirect, send_from_directory, url_for, session, jsonify, abort, send_file
from flask_socketio import SocketIO, emit
import pyperclip
import os, re, datetime
import winsound
import secrets
import qrcode
import socket , time, threading
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from zeroconf import ServiceInfo, Zeroconf
from flask_sqlalchemy import SQLAlchemy
from werkzeug.utils import secure_filename
from flask import render_template
import shutil
import threading, io
import atexit
# ---------------- CONFIG ---------------

app = Flask(__name__, static_folder='static')
app.secret_key = secrets.token_hex(32)
# app.secret_key =  input("Set session password: ")
UPLOAD_FOLDER = "uploads"
if not os.path.exists(UPLOAD_FOLDER):
    os.makedirs(UPLOAD_FOLDER)

app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")

# --------- DataBase ---------

app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///airdrop_history.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db = SQLAlchemy(app)

class Message(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    content = db.Column(db.String, nullable=False)
    sender = db.Column(db.String, nullable=False)
    timestamp = db.Column(db.DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))

class UploadHistory(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    filename = db.Column(db.String, nullable=False)
    sender = db.Column(db.String, nullable=False)
    timestamp = db.Column(db.DateTime, default=lambda: datetime.datetime.now(datetime.timezone.utc))


# --------- STARTUP SETUP ---------

APP_PIN = f"{secrets.randbelow(10**6):06d}"   # random 6-digit PIN each start
SESSION_TOKEN = secrets.token_urlsafe(24)

# APP_PIN = input("🔐 Set access PIN for phone: ").strip()
# # APP_PIN = "4444" # for dev branch
# SESSION_TOKEN = secrets.token_urlsafe(24)

FAILED = {}
FAIL_LOCK = threading.Lock()
MAX_ATTEMPTS = 5
LOCKOUT_SECONDS = 300

def lock_remaining(ip):
    with FAIL_LOCK:
        rec = FAILED.get(ip)
        if rec and rec["locked_until"] > time.time():
            return int(rec["locked_until"] - time.time())
    return 0

def register_failure(ip):
    with FAIL_LOCK:
        rec = FAILED.setdefault(ip, {"count": 0, "locked_until": 0})
        rec["count"] += 1
        if rec["count"] >= MAX_ATTEMPTS:
            rec["locked_until"] = time.time() + LOCKOUT_SECONDS
            rec["count"] = 0

def reset_failures(ip):
    with FAIL_LOCK:
        FAILED.pop(ip, None)

DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")

def pin_ok(pin_input):
    pin = (pin_input or "").strip().translate(DIGITS)   # accepts Persian/Arabic digits
    return secrets.compare_digest(pin.encode(), APP_PIN.encode())

def check_pin_attempt():
    ip = request.remote_addr
    wait = lock_remaining(ip)
    if wait:
        return False, f"Too many attempts. Try again in {wait}s.", 429
    if pin_ok(request.form.get("password")):
        reset_failures(ip)
        session["logged_in"] = True
        return True, None, 200
    register_failure(ip)
    return False, "Wrong PIN. Try again.", 401

def get_local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))   # no packet is sent
        return s.getsockname()[0]
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return "127.0.0.1"
    finally:
        s.close()

LOCAL_IP = get_local_ip()
BASE_URL = f"http://{LOCAL_IP}:5000"

ALLOWED_ORIGINS = [BASE_URL, "http://airdrop.local:5000",
                   "http://127.0.0.1:5000", "http://localhost:5000"]
socketio = SocketIO(app, async_mode="threading", cors_allowed_origins=ALLOWED_ORIGINS)

# ---------------- m DNS ----------------
import atexit

info = ServiceInfo(
    "_http._tcp.local.",
    "AirDropServer._http._tcp.local.",
    addresses=[socket.inet_aton(LOCAL_IP)],
    port=5000,
    properties={},
    server="airdrop.local.",
)
zeroconf = Zeroconf()
zeroconf.register_service(info)

@atexit.register
def _stop_mdns():
    zeroconf.unregister_service(info)
    zeroconf.close()


# ---------------- HTTPS CERT ----------------
def generate_cert():
    if os.path.exists("key.pem") and os.path.exists("cert.pem"):
        return "cert.pem", "key.pem"

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = issuer = x509.Name([
        x509.NameAttribute(NameOID.COUNTRY_NAME, u"US"),
        x509.NameAttribute(NameOID.STATE_OR_PROVINCE_NAME, u"California"),
        x509.NameAttribute(NameOID.LOCALITY_NAME, u"San Francisco"),
        x509.NameAttribute(NameOID.ORGANIZATION_NAME, u"MyApp"),
        x509.NameAttribute(NameOID.COMMON_NAME, u"MyApp LAN"),
    ])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(subject)
        .issuer_name(issuer)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now)
        .not_valid_after(now + datetime.timedelta(days=365))
        .sign(key, hashes.SHA256(), default_backend())
    )

    with open("key.pem", "wb") as f:
        f.write(key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.TraditionalOpenSSL,
            encryption_algorithm=serialization.NoEncryption()
        ))

    with open("cert.pem", "wb") as f:
        f.write(cert.public_bytes(serialization.Encoding.PEM))

    return "cert.pem", "key.pem"

cert_file, key_file = generate_cert()

# ---------------- LOGIN ----------------
PUBLIC_ENDPOINTS = {"login", "login_to_pc", "connect", "logout", "static",
                    "show_info", "connect_qr", "service_worker"}
PUBLIC_PATHS = {"/info", "/connect_qr.png", "/sw.js"}   # both check localhost themselves

@app.before_request
def require_login():
    print("GATE:", request.path, request.endpoint, request.remote_addr)  # temporary
    if (request.endpoint in PUBLIC_ENDPOINTS or request.path in PUBLIC_PATHS
            or session.get("logged_in")):
        return
    if request.path.startswith("/api/"):
        return jsonify({"error": "Unauthorized"}), 401
    return redirect(url_for("login"))


@app.route("/connect")
def connect():
    token = request.args.get("token")

    if not secrets.compare_digest(token or "", SESSION_TOKEN): abort(403)

    session["logged_in"] = True
    return redirect(url_for("send_page"))

def check_pin_attempt():
    ip = request.remote_addr
    wait = lock_remaining(ip)
    if wait:
        return False, (f"<script>alert('Too many attempts. Try again in {wait}s'); window.location=location.pathname;</script>", 429)
    if pin_ok(request.form.get("password")):
        reset_failures(ip)
        session["logged_in"] = True
        return True, None
    register_failure(ip)
    return False, ("<script>alert('Wrong PIN'); window.location=location.pathname;</script>", 401)


@app.route("/", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        ok, error, status = check_pin_attempt()
        if ok:
            return redirect(url_for("send_page"))
        return render_template("login.html", error=error), status
    if session.get("logged_in"):
        return redirect(url_for("send_page"))   # installed app opens straight in
    return render_template("login.html")


@app.route("/pc", methods=["GET", "POST"])
def login_to_pc():
    if request.method == "POST":
        ok, error, status = check_pin_attempt()
        if ok:
            return redirect(url_for("viewer"))
        return render_template("login2pc.html", error=error), status
    return render_template("login2pc.html")

@app.route("/sw.js")
def service_worker():
    resp = send_from_directory(app.static_folder, "sw.js", mimetype="application/javascript")
    resp.headers["Cache-Control"] = "no-cache"   # browser always checks for a new worker
    return resp

# ---------------- SEND PAGE ----------------
@app.route("/send")
def send_page():
    if not session.get("logged_in"):
        return

    return render_template("send.html")


# ---------------- WEBSOCKET ----------------
@socketio.on("send_message")
def handle_message(data):
    if not session.get("logged_in"):
        return {"ok": False}

    text = data.get("text")
    if not text: return
    pyperclip.copy(text)

    sender = session.get("device_name", "Unknown")
    db.session.add(Message(content=text, sender=sender))
    db.session.commit()

    # Auto open URL
    url_pattern = r"(https?://[^\s]+)"
    match = re.search(url_pattern, text)
    if match:
        import webbrowser
        webbrowser.open(match.group())

    winsound.MessageBeep(winsound.MB_OK)
    print("Received:", text)
    return {"ok": True}

@socketio.on('start_text_send')
def send_progress(data):
    text = data["text"]
    for i in range(len(text)):
        time.sleep(0.01)
        percent = int((i+1)/len(text)*100)
        emit('progress_update', {'progress': percent})

# !!---------------- PC ==> Phone ----------------
SHARED_FOLDER = os.path.abspath(UPLOAD_FOLDER)


@app.route('/api/status', methods=['GET'])
def server_status():
    if not session.get("logged_in"):
        return redirect(url_for("login"))
    
    return jsonify({
        'status': 'online',
        'server_time': datetime.datetime.now().isoformat(),
        'clients_connected': len(socketio.server.manager.rooms.get('/', {}))
    }), 200

@app.route('/api/network/info', methods=['GET'])
def network_info():
    hostname = socket.gethostname()
    local_ip = socket.gethostbyname(hostname)
    if not session.get("logged_in"):
        return redirect(url_for("login"))
    
    return jsonify({
        'hostname': hostname,
        'local_ip': local_ip,
        'port': 5000,
        'websocket_url': f'ws://{local_ip}:5000'
    }), 200

@app.route("/api/mobile/recive", methods=["POST"])
def mobile_recive():
    if not session.get("logged_in"):
        return redirect(url_for("login"))
    try:
        data = request.get_json()

        if not data:
            return jsonify({'error': 'No JSON data provided'}), 400

        device_id = data.get('device_id')
        payload = data.get('data')
        
        # Process the data (store, broadcast, etc.)
        print(f"Received from mobile {device_id}: {payload}")

        socketio.emit('mobile_data', {
            'device_id': device_id,
            'data': payload,
            'timestamp': datetime.datetime.now().isoformat()
        })
        
        return jsonify({
            'status': 'success',
            'message': 'Data received',
            'device_id': device_id
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@socketio.on('mobile_connect')
def handle_mobile_connect(data):
    device_id = data.get('device_id')
    device_type = data.get('device_type', 'mobile')
    
    print(f"Mobile device connected: {device_id}")
    
    if 'mobile_devices' not in session:
        session['mobile_devices'] = []
    
    session['mobile_devices'].append({
        'id': device_id,
        'type': device_type,
        'connected_at': datetime.datetime.now().isoformat()
    })


    emit('mobile_connected', {
        'status': 'connected',
        'server_time': datetime.datetime.now().isoformat()
    })

@socketio.on('mobile_data_stream')
def handle_mobile_stream(data):
    socketio.emit('stream_update', {
        'source': 'mobile',
        'data': data,
        'timestamp': datetime.datetime.now().isoformat()
    })



# --- Helper function to get file metadata ---
def get_file_metadata(folder_path):
    files_data = []
    try:
        for filename in os.listdir(folder_path):
            filepath = os.path.join(folder_path, filename)
            if os.path.isfile(filepath):
                file_stat = os.stat(filepath)
                mod_time = datetime.datetime.fromtimestamp(file_stat.st_mtime)
                file_size = file_stat.st_size # Size in bytes

                # Determining file type for icon mapping
                _, ext = os.path.splitext(filename)
                ext = ext.lower()
                file_type = "unknown"
                if ext in ['.pdf']:
                    file_type = "pdf"
                elif ext in ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff']:
                    file_type = "image"
                elif ext in ['.zip', '.rar', '.tar', '.gz', '.7z']:
                    file_type = "archive"
                elif ext in ['.mp3', '.wav', '.aac', '.flac', '.ogg']:
                    file_type = "audio"
                elif ext in ['.mp4', '.avi', '.mov', '.wmv', '.mkv']:
                    file_type = "video"
                elif ext in ['.txt', '.doc', '.docx', '.odt', '.rtf']:
                    file_type = "document"

                files_data.append({
                    "name": filename,
                    "size_bytes": file_size,
                    "modified_timestamp": mod_time.timestamp(),
                    "modified_date": mod_time.strftime('%Y-%m-%d %H:%M:%S'),
                    "type": file_type,
                    "extension": ext
                })
    except Exception as e:
        print(f"Error accessing shared folder: {e}")
        return []
    return files_data

# --- Routes ---

@app.route("/api/files")
def files():
    if not session.get("logged_in"):
        return redirect(url_for("login"))
    newFilesData = get_file_metadata(SHARED_FOLDER)
    return newFilesData

@app.route("/viewer")
def viewer():
    if not session.get("logged_in"):
        return jsonify({"error": "Unauthorized"}), 401

    all_files_data = get_file_metadata(SHARED_FOLDER)
    return render_template("viewer.html", files_data=all_files_data)

#!! PC → Phone endpoint
@app.route("/api/download/<filename>", methods=["GET"])
def download_file(filename):
    if not session.get("logged_in"):
        return jsonify({"error": "Unauthorized"}), 401
    
    file_path = os.path.join(UPLOAD_FOLDER, filename)
    if not os.path.exists(file_path):
        return jsonify({"error": "File not found"}), 404

    return send_from_directory(SHARED_FOLDER, filename, as_attachment=True)


@socketio.on("request_file_list")
def handle_file_list_request():
    if not session.get("logged_in"):
        return

    files = []
    for filename in os.listdir(UPLOAD_FOLDER):
        file_path = os.path.join(UPLOAD_FOLDER, filename)
        if os.path.isfile(file_path):
            files.append({
                "name": filename,
                "size": os.path.getsize(file_path),
                "modified": os.path.getmtime(file_path),
                "type": mimetypes.guess_type(file_path)[0] or "application/octet-stream"
            })

    emit("file_list", {"files": files}, room=request.sid)


# ---------------- FILE UPLOAD ----------------
@app.route("/api/upload", methods=["POST"])
def upload_file():
    if not session.get("logged_in"):
        return jsonify({"message": "Not authorized"})

    file = request.files.get("file")
    if not file:
        return jsonify({"message": "No file selected"})

    filename = secure_filename(file.filename)
    if not filename:
        filename = f"{int(time.time())}_upload"

    path = os.path.join(UPLOAD_FOLDER, filename)
    file.save(path)
    print("File saved:", path)
    winsound.MessageBeep(winsound.MB_OK)
    return jsonify({"message":"File uploaded successfully!"})


# ---------------- FILE CHUNK UPLOAD ----------------
CHUNKS_FOLDER = "uploads/chunks"
if not os.path.exists(CHUNKS_FOLDER):
    os.makedirs(CHUNKS_FOLDER)

UPLOAD_PROGRESS = {}

@app.route("/api/upload_chunk", methods=["POST"])
def upload_chunk():
    file_id = secure_filename(request.form.get("file_id", ""))
    try:
        chunk_index = int(request.form["chunk_index"])
        total_chunks = int(request.form["total_chunks"])
    except (KeyError, ValueError):
        abort(400)
    chunk = request.files.get("chunk")
    if not file_id or not chunk or not (0 <= chunk_index < total_chunks <= 10000):
        abort(400)

    file_dir = os.path.join(CHUNKS_FOLDER, file_id)
    os.makedirs(file_dir, exist_ok=True)

    chunk_path = os.path.join(file_dir, str(chunk_index))
    chunk.save(chunk_path)

    UPLOAD_PROGRESS.setdefault(file_id, set()).add(chunk_index)

    if len(UPLOAD_PROGRESS[file_id]) == total_chunks:
        final_path = os.path.join(UPLOAD_FOLDER, file_id)

        with open(final_path, "wb") as f:
            for i in range(total_chunks):
                with open(os.path.join(file_dir, str(i)), "rb") as part:
                    f.write(part.read())

        shutil.rmtree(file_dir)
        del UPLOAD_PROGRESS[file_id]

        return jsonify({"status": "complete"})

    return jsonify({"status": "incomplete"})


# ---------------- LOGOUT ----------------
@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))

@socketio.on("connect")
def client_connect():
    if not session.get("logged_in"):
        return
    emit("status", {"message": "connected", "ip": request.remote_addr}, broadcast=True)

@socketio.on("disconnect")
def client_disconnect():
    if not session.get("logged_in"):
        return
    emit("status", {"message": "disconnected"}, broadcast=True)



# ---------------- RUN ----------------
@app.route("/history")
def show_history():
    if not session.get("logged_in"):
        return redirect(url_for("login"))
    messages = Message.query.order_by(Message.timestamp.desc()).all()
    uploads = UploadHistory.query.order_by(UploadHistory.timestamp.desc()).all()
    return render_template("history.html", messages=messages, uploads=uploads)


def is_local():
    return request.remote_addr in ("127.0.0.1", "::1")

@app.route("/qr")
def connect_qr():
    if not is_local():
        abort(404)
    img = qrcode.make(f"{BASE_URL}/connect?token={SESSION_TOKEN}")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png")

@app.route("/info")
def show_info():
    if not is_local():
        abort(404)
    return render_template("info.html", token=SESSION_TOKEN, BaseUrl=BASE_URL,
                           IP=LOCAL_IP, pin=APP_PIN)


def run_server():
    print("-" * 60)
    print(f"⚡️ Server starting...")
    print(f"   Local IP Address: {LOCAL_IP}")
    print(f"   Base URL (IP): {BASE_URL}")
    print(f"   Access URL: http://airdrop.local:5000")
    print(f"   QR Code saved as: connect-qr.png")
    print("-" * 60)

    print(f"   PIN: {APP_PIN}")
    socketio.run(app, host="0.0.0.0", port=5000,
                 debug=False, use_reloader=False,
                 allow_unsafe_werkzeug=True)



if __name__ == "__main__":
    run_server()