# 📡 AirDrop LAN

A lightweight AirDrop-style file and text sharing app for your local network, built with **Flask + Socket.IO**. Send text and files from your phone to your PC, and download files from your PC to your phone.

> **Windows only** for now (uses `winsound`).

---

## 🚀 Features

**Phone → PC**
- 🔐 Random 6-digit PIN generated on every start, or instant login by scanning a QR code
- 📤 Send text: copied to the PC clipboard, links open automatically in the PC browser, PC beeps
- 📂 Drag & drop or choose multiple files (upload queue)
- 📊 Chunked uploads (8 MB chunks, 3 automatic retries per chunk) for large files
- ⚡ Live progress bar with speed, completion sound and checkmark

**PC → Phone**
- 📥 `/pc` page lists files from the `uploads/` folder with search, sorting (name / size / date), pull-to-refresh and one-tap download

**General**
- 🔒 Every page and API requires login
- 🛡 Brute-force protection: 5 wrong PINs locks that IP for 5 minutes
- 🔢 PIN input accepts Persian/Arabic digits
- 🌐 Reachable at `http://airdrop.local:5000` (mDNS) or the PC's IP
- 🌗 Dark / Light mode
- 📲 PWA manifest + service worker with an offline "PC not reachable" page
- 🗂 `/history` page with saved text messages (SQLite)

---

## 📁 Project Structure

```
project/
├── main.py              # Flask + Socket.IO server
├── requirements.txt
├── RunME.bat            # Windows shortcut: runs main.py
├── cert_gen.py          # Generates key.pem / cert.pem (self-signed)
├── makek_icons.py       # Generates PWA icons into static/icons
│
├── templates/
│   ├── base.html        # Layout, PWA + service worker registration
│   ├── login.html       # PIN login (phone)
│   ├── login2pc.html    # PIN login for /pc
│   ├── send.html        # Send text / upload files
│   ├── viewer.html      # PC files list for download
│   ├── info.html        # QR + PIN page (PC only)
│   └── history.html     # Message history
│
├── static/
│   ├── app.js           # Send page logic (chunked upload, queue)
│   ├── pc.js            # Viewer logic (search, sort, refresh)
│   ├── theme.js, sw.js, manifest.json, offline.html
│   ├── style.css, viewer.css, all.min.css
│   ├── package.json     # Socket.IO client (installed with npm)
│   └── icons/
│
└── uploads/             # Received files + files shared to phone
    └── chunks/          # Temporary upload chunks
```

---

## ⚙ Installation

### 1. Clone

```bash
git clone https://github.com/snipguy/LAN_AirDrop.git
cd LAN_AirDrop
```

### 2. Python environment (recommended)

```bash
python -m venv venv
venv\Scripts\activate
```

### 3. Python dependencies

```bash
pip install -r requirements.txt
```

If PyPI is blocked, use the Megan mirror:

```bash
pip install -r requirements.txt --index-url https://hub.megan.ir/pypi/simple
```

### 4. Socket.IO client (required, the pages load it from `static/node_modules`)

```bash
cd static
npm install
cd ..
```

### 5. PWA icons (first time only)

```bash
python makek_icons.py
```

---

## ▶ Usage

1. Connect both devices to the same network (a phone hotspot works).
2. Start the server: `python main.py` (or double-click `RunME.bat`).
3. The terminal prints the **PIN** and the server address.

### Connect the phone

- **QR (fastest):** on the PC open `http://127.0.0.1:5000/info`, scan the QR code with the phone. No PIN needed.
- **PIN:** open `http://<PC_IP>:5000` or `http://airdrop.local:5000` on the phone and enter the PIN from the terminal.

### Send to PC

Type text and press **Send Text**, or drop / choose files. Files are saved in `uploads/`.

### Download from PC to phone

1. Put files in the `uploads/` folder.
2. On the phone open `http://<PC_IP>:5000/pc` and enter the PIN.
3. Search, sort and tap the download button.

---

## 🔐 Security Notes

- Local network use only. Do not expose it to the internet.
- The PIN and session secret are regenerated on every start, so everyone has to log in again after a restart.
- `/info` and `/qr` only work from the PC itself (localhost), because they reveal the PIN and login token.
- The server currently runs over plain **HTTP**. `cert_gen.py` and the auto-generated `key.pem` / `cert.pem` exist, but are not used by `run_server()` yet. Browsers only allow PWA install and service workers on HTTPS or localhost, so installing the PWA on a phone over the LAN IP needs HTTPS enabled first.
- `key.pem`, `cert.pem`, `*.db`, `uploads/` and `static/node_modules/` are in `.gitignore`.

---

## 🛠 Troubleshooting

| Problem | Fix |
|---|---|
| Page loads but status stays "Connecting..." | Run `npm install` inside `static/` (Socket.IO client missing) |
| Phone can't reach the PC | Same Wi-Fi/hotspot? Allow Python through Windows Firewall on port 5000 |
| `airdrop.local` doesn't open | Use the IP address instead (some phones don't support mDNS) |
| "Too many attempts" | Wait 5 minutes or restart the server |

---

## 💡 Future Improvements

- HTTPS mode so the PWA can be installed on phones
- Real-time device status indicator
- Upload ETA counter
- Save upload history alongside messages
- Cross-platform sound/notification support (Linux/macOS)

---

## ☕ Support

If you find this project useful: https://coffeebede.com/snipguy

## 📜 License

MIT License
