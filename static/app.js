// ==========================
// SOCKET CONNECTION
// ==========================
var socket = io();


// ==========================
// SEND TEXT
// ==========================
function sendText() {
    const textArea = document.getElementById("text");
    if (!textArea) return;
    const text = textArea.value.trim();
    if (!text) return;

    const box = document.getElementById("message");
    if (box) { box.innerText = "Sending..."; box.style.opacity = "0.6"; }

    socket.timeout(5000).emit("send_message", { text: text }, function (err, res) {
        if (box) box.style.opacity = "1";
        if (err || !res || !res.ok) {
            if (box) box.innerText = "❌ Not sent. Check the connection or log in again.";
            showToast("Message not sent");
            return; // text stays in the box so nothing is lost
        }
        textArea.value = "";
        if (box) box.innerText = "✔ Sent";
        showToast("Sent to PC");
    });
}

// ==========================
// STATUS INDICATOR
// ==========================
function setStatus(text) {
    const el = document.getElementById("status");
    if (el) el.innerText = text;
}
socket.on("connect", () => setStatus("🟢 Connected"));
socket.on("disconnect", () => setStatus("🔴 Disconnected, reconnecting..."));

// ==========================
// TOAST FUNCTION
// ==========================
function showToast(msg) {
    let toast = document.getElementById("toast");
    if (!toast) return;

    toast.innerText = msg;
    toast.classList.add("show");

    setTimeout(() => {
        toast.classList.remove("show");
    }, 2000);
}

// ==========================
// LOGOUT
// ==========================
function logout() {
    window.location.href = "/logout";
}

// ==========================
// FILE UPLOAD (CHUNKED)
// ==========================
function showSuccess() {
    const check = document.getElementById("successCheck");
    check.classList.add("show");

    setTimeout(() => {
        check.classList.remove("show");
    }, 2000);
}

const CHUNK_SIZE = 8 * 1024 * 1024; // 8MB
const MAX_RETRIES = 3;

const queue = [];
let uploading = false;
let batchTotal = 0;
let batchDone = 0;
let queueLabel = "";

let uploadStartTime = 0;



function formatBytes(bytes) {
    if (!bytes) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return (bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0) + " " + units[i];
}

function setUploadInfo(text) {
    const el = document.getElementById("uploadInfo");
    if (el) el.innerText = queueLabel + text;
}

function updateProgress(uploadedBytes, totalBytes) {
    const percent = totalBytes ? Math.min(100, Math.floor((uploadedBytes / totalBytes) * 100)) : 100;
    const bar = document.getElementById("uploadBar");
    if (bar) bar.style.width = percent + "%";

    const elapsed = (Date.now() - uploadStartTime) / 1000;
    const speed = elapsed > 0 ? uploadedBytes / elapsed : 0;
    setUploadInfo(percent + "% • " + formatBytes(speed) + "/s");
}

function uploadFile(file, onDone) {
    if (!file) return;

    uploadStartTime = Date.now();
    updateProgress(0, file.size);

    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
    const fileId = Date.now() + "_" + file.name.replace(/ /g, "_");

    function fail(message) {
        queue.length = 0; // stop the remaining files so the error stays visible
        setUploadInfo("❌ " + file.name + ": " + message);
        showToast(message);
        if (onDone) onDone();
    }

    function finish() {
        const bar = document.getElementById("uploadBar");
        if (bar) bar.style.width = "100%";
        setUploadInfo("✔ " + file.name + " (" + formatBytes(file.size) + ")");
        showToast("Uploaded " + file.name);
        addToHistory(file.name);
        if (queue.length === 0) { // sound and checkmark once, after the last file
            showSuccess();
            playSuccessSound();
        }
        if (onDone) onDone();
    }

    function sendChunk(index, attempt) {
        const start = index * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);

        const formData = new FormData();
        formData.append("file_id", fileId);
        formData.append("chunk_index", index);
        formData.append("total_chunks", totalChunks);
        formData.append("chunk", file.slice(start, end));

        function retry() {
            if (attempt < MAX_RETRIES) {
                setUploadInfo("Connection problem, retrying (" + attempt + "/" + MAX_RETRIES + ")...");
                setTimeout(() => sendChunk(index, attempt + 1), 1000 * attempt);
            } else {
                fail("Upload failed. Check the connection and try again.");
            }
        }

        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/upload_chunk", true);

        xhr.upload.onprogress = function (e) {
            if (e.lengthComputable) {
                updateProgress(Math.min(start + e.loaded, end), file.size);
            }
        };

        xhr.onload = function () {
            if (xhr.status === 401) {
                window.location.href = "/"; // session expired
                return;
            }
            let status = null;
            if (xhr.status === 200) {
                try { status = JSON.parse(xhr.responseText).status; } catch (e) {}
            }
            const isLast = index === totalChunks - 1;
            if (status === "complete" && isLast) return finish();
            if (status === "incomplete" && !isLast) return sendChunk(index + 1, 1);
            retry(); // bad status, wrong response, or server error
        };

        xhr.onerror = retry;
        xhr.ontimeout = retry;
        xhr.send(formData);
    }

    sendChunk(0, 1);
}

function enqueueFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    if (!uploading) { batchTotal = 0; batchDone = 0; }
    queue.push(...list);
    batchTotal += list.length;
    if (!uploading) processQueue();
}

function processQueue() {
    if (queue.length === 0) {
        uploading = false;
        queueLabel = "";
        return;
    }
    uploading = true;
    queueLabel = batchTotal > 1 ? "[" + (batchDone + 1) + "/" + batchTotal + "] " : "";
    const file = queue.shift();
    uploadFile(file, function () { batchDone++; processQueue(); });
}

// ==========================
// DRAG & DROP
// ==========================
document.addEventListener("DOMContentLoaded", function() {
    let dropZone = document.getElementById("dropZone");
    let fileInput = document.getElementById("fileInput");

    if (dropZone) {
        dropZone.addEventListener("dragover", function(e) {
            e.preventDefault();
            dropZone.style.background = "#333";
        });

        dropZone.addEventListener("dragleave", function() {
            dropZone.style.background = "";
        });

        dropZone.addEventListener("drop", function(e) {
            e.preventDefault();
            dropZone.style.background = "";
            enqueueFiles(e.dataTransfer.files);
            uploadFile(e.dataTransfer.files[0]);
        }); 
    }

    if (fileInput) {
        fileInput.addEventListener("change", function() {
            uploadFile(this.files[0]);
            this.value = "";
            enqueueFiles(this.files);
            this.value = "";
        });
    }
});


function addToHistory(filename) {
    const li = document.createElement("li");
    li.textContent = "📄 " + filename;
    document.getElementById("fileHistory").prepend(li);
}


let deferredPrompt;

window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;

    showInstallButton();
});

function showInstallButton() {
    const btn = document.createElement("button");
    btn.innerText = "📲 Install App";
    btn.style.marginTop = "15px";
    btn.onclick = async() => {
        btn.remove();
        deferredPrompt.prompt();
        deferredPrompt = null;
    };

    document.querySelector(".card").appendChild(btn);
}


function playSuccessSound() {
    const audio = new Audio("https://actions.google.com/sounds/v1/cartoon/clang_and_wobble.ogg");
    audio.volume = 0.4;
    audio.play().catch(() => {});
}
