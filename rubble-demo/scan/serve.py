"""Opens the Rubble robot test with video upload. Your video stays on this Mac.
Usage: python3 serve.py   then open http://localhost:8791"""
import json, re, secrets, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from video_to_site import ScanError, convert

ROOT, PORT, LIMIT = Path(__file__).resolve().parent.parent, 8791, 4 * 1024 ** 3
FILES = {"/": ("index.html", "text/html"), "/engine.js": ("engine.js", "text/javascript"), "/app.js": ("app.js", "text/javascript"), "/example.json": ("example.json", "application/json"), "/site.js": ("site.js", "text/javascript"), "/live.js": ("live.js", "text/javascript"), "/robots.js": ("robots.js", "text/javascript")}
KEY, lock = secrets.token_urlsafe(24), threading.Lock()
job = {"busy": False, "text": "", "frac": 0, "error": "", "site": None, "id": 0}


def work(path, name):
    def status(t, f): job.update(text=t, frac=f)
    try:
        job["site"] = json.dumps(convert(path, name, status)).encode()
    except ScanError as e:
        job["error"] = str(e)
    except Exception as e:
        print("scan failed:", repr(e)); job["error"] = "Something went wrong while making the 3D model. The terminal window shows the details."
    finally:
        path.unlink(missing_ok=True); job["busy"] = False


class App(BaseHTTPRequestHandler):
    def send(self, code, body=b"", kind="application/json"):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code); self.send_header("Content-Type", kind + "; charset=utf-8"); self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store"); self.send_header("X-Content-Type-Options", "nosniff"); self.end_headers()
        if self.command != "HEAD": self.wfile.write(body)

    def local(self):  # only pages from this app may talk to it, not other websites
        return self.headers.get("Host") in (f"localhost:{PORT}", f"127.0.0.1:{PORT}")

    def do_GET(self):
        path = self.path.split("?")[0]
        if not self.local(): return self.send(403)
        if path == "/scan/status": return self.send(200, {k: job[k] for k in ("busy", "text", "frac", "error", "id")} | {"ready": job["site"] is not None})
        if path == "/scan/site" and job["site"]: return self.send(200, job["site"])
        if path in FILES and (ROOT / FILES[path][0]).exists():
            b = (ROOT / FILES[path][0]).read_bytes()
            if path == "/": b = b.replace(b"<head>", f'<head><meta name="scan-key" content="{KEY}">'.encode(), 1)
            return self.send(200, b, FILES[path][1])
        self.send(404, {"error": "Not found"})

    def do_POST(self):
        self.close_connection = True
        size = int(self.headers.get("Content-Length") or 0)
        if not self.local() or self.path != "/scan" or not secrets.compare_digest(self.headers.get("X-Scan-Key", ""), KEY): return self.send(403, {"error": "Not allowed"})
        if not 0 < size <= LIMIT: return self.send(413, {"error": "The video must be smaller than 4 GB."})
        with lock:
            if job["busy"]: return self.send(409, {"error": "Another video is still being worked on."})
            job.update(busy=True, text="Receiving the video", frac=0, error="", site=None, id=job["id"] + 1)
        name = re.sub(r"[^\w .-]", "", unquote(self.headers.get("X-Name", "")))[:60] or "My scan"; path = None
        try:
            with tempfile.NamedTemporaryFile(prefix="rubble-", suffix=(Path(name).suffix or ".mov"), delete=False) as f:
                path = Path(f.name); left = size
                while left:
                    b = self.rfile.read(min(1 << 20, left))
                    if not b: raise ConnectionError
                    f.write(b); left -= len(b)
        except OSError:
            if path: path.unlink(missing_ok=True)
            job.update(busy=False, error="The upload was interrupted."); return
        threading.Thread(target=work, args=(path, Path(name).stem), daemon=True).start(); self.send(202, {"id": job["id"]})

    def log_message(self, *a): pass


if __name__ == "__main__":
    print(f"Open http://localhost:{PORT} in your browser. Press Ctrl+C here to stop.")
    try: ThreadingHTTPServer(("127.0.0.1", PORT), App).serve_forever()
    except KeyboardInterrupt: pass
