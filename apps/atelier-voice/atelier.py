"""Atelier Voice. Local, single-user multi-engine phrase renderer."""

import hashlib
import io
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import secrets
from threading import Lock
import webbrowser

import engines
import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent
MODELS = {
    "kokoro-v1.0.onnx": "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
LANGS = {"en-gb", "en-us", "fr-fr", "es", "it", "hi", "pt-br"}


def engine():
    for name, digest in MODELS.items():
        with (ROOT / "models" / name).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != digest:
                raise ValueError(f"Unexpected model checksum for {name}")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    opts.inter_op_num_threads = 1
    model, voices = [str(ROOT / "models" / n) for n in MODELS]
    session = ort.InferenceSession(model, opts, providers=["CPUExecutionProvider"])
    return Kokoro.from_session(session, voices)


def render(k, req, packs=None):
    key = req.get("engine", "kokoro") if isinstance(req, dict) else None
    if key != "kokoro" and (not packs or key not in packs):
        raise ValueError("Unavailable engine")
    allowed = k.get_voices() if key == "kokoro" else packs[key]
    limit = 700 if key == "sing" else 240
    text, voice, lang, speed = [req[key] for key in ("text", "voice", "lang", "speed")]
    if (
        not isinstance(text, str)
        or not 1 <= len(text.strip()) <= limit
        or len(text) > limit
        or not any(c.isalnum() for c in text)
        or voice not in allowed
        or lang not in LANGS
        or type(speed) not in (int, float)
        or not 0.65 <= speed <= 1.4
    ):
        raise ValueError("Invalid input")
    if key == "kokoro":
        samples, sr = k.create(text.strip(), voice=voice, lang=lang, speed=speed)
    else:
        samples, sr = engines.perform(k, key, text.strip(), voice, speed)
    if (
        not len(samples)
        or not np.isfinite(samples).all()
        or np.max(np.abs(samples)) < 0.001
    ):
        raise ValueError("No audio")
    out = io.BytesIO()
    sf.write(
        out,
        samples * (0.9 / np.max(np.abs(samples))),
        sr,
        format="WAV",
        subtype="PCM_16",
    )
    return out.getvalue()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def reply(self, body=b"", mime="text/plain", status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            "script-src 'self' 'unsafe-inline' data:; worker-src 'self' data: blob:; "
            "media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'self'; "
            "base-uri 'none'; form-action 'none'",
        )
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.reply(status=403)
        if self.path == "/":
            page = (ROOT / "voice.html").read_text(encoding="utf-8")
            self.reply(
                page.replace("__CONFIG__", self.server.config).encode(),
                "text/html; charset=utf-8",
            )
        elif self.path == "/box":
            self.reply(
                (ROOT / "box/index.html").read_bytes(), "text/html; charset=utf-8"
            )
        else:
            self.reply(status=404)

    def do_POST(self):
        s = self.server
        if (
            self.path != "/render"
            or self.headers.get("Host") != s.host
            or self.headers.get("Origin") != "http://" + s.host
            or self.headers.get("X-Voice") != s.token
            or self.headers.get_content_type() != "application/json"
        ):
            return self.reply(status=403)
        if not s.lock.acquire(False):
            return self.reply(status=429)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 1 <= size <= 4096:
                return self.reply(status=413)
            data = render(s.model, json.loads(self.rfile.read(size)), s.packs)
        except (ValueError, KeyError, TypeError, IndexError, RuntimeError):
            return self.reply(status=400)
        except Exception as exc:
            print("Renderer failure:", type(exc).__name__, flush=True)
            return self.reply(status=500)
        finally:
            s.lock.release()
        self.reply(data, "audio/wav")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.model = engine()
        server.lock = Lock()
        server.host = "127.0.0.1:" + str(server.server_port)
        server.token = secrets.token_hex(32)
        server.packs = engines.available()
        server.config = json.dumps(
            dict(
                packs=server.packs,
                token=server.token,
                voices=sorted(server.model.get_voices()),
            )
        )
        url = "http://" + server.host
        print(url, flush=True)
        if not os.getenv("ATELIER_NO_BROWSER"):
            webbrowser.open(url)
        server.serve_forever()
