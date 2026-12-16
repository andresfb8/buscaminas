#!/usr/bin/env python3
"""Buscaminas local server: static game files + 1v1 duel rooms API + QR codes.

Usage:  python server.py [port]        (default port 8080)
The server binds 0.0.0.0 so phones on the same Wi-Fi can open http://<pc-ip>:<port>/.
Rooms live in memory; no database, no external dependencies (qrcode is optional, only for /api/qr).
"""
import io
import json
import os
import random
import re
import secrets
import sys
import threading
import time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
LOG_PATH = os.path.join(ROOT, "server.log")


def log(msg):
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + str(msg) + "\n")
    except Exception:
        pass


ROOM_TTL_MS = 6 * 3600 * 1000
MAX_BODY = 64 * 1024
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"  # no I, O, 0, 1
LEVELS = {
    "beginner": (9, 9, 10),
    "intermediate": (16, 16, 40),
    "advanced": (22, 16, 62),
    "expert": (26, 18, 86),
    "master": (30, 18, 110),
}
ROLES = ("host", "guest")

rooms = {}
rooms_lock = threading.RLock()
qr_cache = {}

try:
    import qrcode  # optional
except Exception:  # pragma: no cover
    qrcode = None


def now_ms():
    return int(time.time() * 1000)


def other_role(role):
    return "guest" if role == "host" else "host"


def new_progress():
    return {"revealed": 0, "alive": True, "finished": False, "result": None, "time": None}


def clean_name(name, fallback):
    if not isinstance(name, str):
        return fallback
    name = re.sub(r"[\x00-\x1f\x7f<>]", "", name).strip()
    name = re.sub(r"\s+", " ", name)[:16]
    return name or fallback


def make_code():
    for _ in range(500):
        code = "".join(random.choice(CODE_ALPHABET) for _ in range(4))
        if code not in rooms:
            return code
    raise RuntimeError("could not allocate a room code")


def validate_board(level, board):
    if level not in LEVELS or not isinstance(board, dict):
        return None
    rows, cols, mines = LEVELS[level]
    n = rows * cols
    if board.get("rows") != rows or board.get("cols") != cols or board.get("mines") != mines:
        return None
    m, a = board.get("mine"), board.get("adj")
    if not (isinstance(m, list) and isinstance(a, list) and len(m) == n and len(a) == n):
        return None
    if not all(isinstance(x, (int, float)) for x in m) or not all(isinstance(x, (int, float)) for x in a):
        return None
    m = [1 if x else 0 for x in m]
    a = [max(0, min(8, int(x))) for x in a]
    if sum(m) != mines:
        return None
    opening = board.get("opening")
    if not isinstance(opening, int) or isinstance(opening, bool) or not (0 <= opening < n) or m[opening]:
        return None
    return {"level": level, "rows": rows, "cols": cols, "mines": mines, "opening": opening,
            "mine": m, "adj": a, "noGuess": bool(board.get("noGuess", True))}


def bump(room):
    room["rev"] += 1
    room["updatedAt"] = now_ms()


def sync_room(room, now=None):
    now = now or now_ms()
    if room["status"] == "countdown" and now >= room["startAt"]:
        room["status"] = "racing"
        bump(room)


def reset_round(room):
    room["progress"] = {"host": new_progress(), "guest": new_progress()}
    room["winner"] = None
    room["reason"] = None
    room["rematchRequest"] = False


def public_room(room, now=None):
    now = now or now_ms()
    sync_room(room, now)
    host, guest = room["host"], room["guest"]
    board = room["board"]
    return {
        "code": room["code"], "level": room["level"], "round": room["round"], "rev": room["rev"],
        "status": room["status"], "startAt": room["startAt"], "now": now,
        "host": {"name": host["name"], "connected": now - host["seen"] < 15000},
        "guest": ({"name": guest["name"], "connected": now - guest["seen"] < 15000} if guest else None),
        "progress": room["progress"], "winner": room["winner"], "reason": room["reason"],
        "rematchRequest": room["rematchRequest"], "totalSafe": board["rows"] * board["cols"] - board["mines"],
        "board": board,
    }


def online_map(room, now):
    return {"host": now - room["host"]["seen"] < 15000,
            "guest": bool(room["guest"] and now - room["guest"]["seen"] < 15000)}


def role_of(room, token):
    if not isinstance(token, str) or not token:
        return None
    if secrets.compare_digest(token, room["host"]["id"]):
        return "host"
    if room["guest"] and secrets.compare_digest(token, room["guest"]["id"]):
        return "guest"
    return None


def touch(room, role, now):
    room[role]["seen"] = now
    room["updatedAt"] = now


def gc_rooms(now):
    dead = [c for c, r in rooms.items() if now - r["updatedAt"] > ROOM_TTL_MS]
    for c in dead:
        rooms.pop(c, None)


# ---------------- API ----------------
class ApiError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def api_create(body):
    name = clean_name(body.get("name"), "Jugador 1")
    level = body.get("level")
    board = validate_board(level, body.get("board"))
    if not board:
        raise ApiError(400, "bad_board", "Tablero no válido.")
    now = now_ms()
    with rooms_lock:
        gc_rooms(now)
        code = make_code()
        room = {
            "code": code, "level": level, "board": board, "round": 1, "rev": 1,
            "status": "lobby", "startAt": 0, "createdAt": now, "updatedAt": now,
            "host": {"id": secrets.token_hex(16), "name": name, "seen": now},
            "guest": None,
            "progress": {"host": new_progress(), "guest": new_progress()},
            "winner": None, "reason": None, "rematchRequest": False,
        }
        rooms[code] = room
        token = room["host"]["id"]
        return {"playerId": token, "role": "host", "room": public_room(room, now)}


def api_join(code, body):
    name = clean_name(body.get("name"), "Jugador 2")
    now = now_ms()
    with rooms_lock:
        room = rooms.get(code)
        if not room:
            raise ApiError(404, "no_room", "No existe ninguna sala con ese código.")
        sync_room(room, now)
        if room["guest"] is not None:
            raise ApiError(409, "full", "La sala ya está completa.")
        if room["status"] != "lobby":
            raise ApiError(409, "started", "La partida ya ha empezado.")
        room["guest"] = {"id": secrets.token_hex(16), "name": name, "seen": now}
        bump(room)
        token = room["guest"]["id"]
        return {"playerId": token, "role": "guest", "room": public_room(room, now)}


def api_get(code, token, since_rev):
    now = now_ms()
    with rooms_lock:
        room = rooms.get(code)
        if not room:
            raise ApiError(404, "no_room", "La sala ya no existe.")
        role = role_of(room, token)
        if not role:
            raise ApiError(403, "forbidden", "No perteneces a esta sala.")
        touch(room, role, now)
        sync_room(room, now)
        if since_rev is not None and since_rev == room["rev"]:
            return {"same": True, "rev": room["rev"], "now": now, "online": online_map(room, now)}
        return {"same": False, "role": role, "room": public_room(room, now)}


def _room_for(code, token, now):
    room = rooms.get(code)
    if not room:
        raise ApiError(404, "no_room", "La sala ya no existe.")
    role = role_of(room, token)
    if not role:
        raise ApiError(403, "forbidden", "No perteneces a esta sala.")
    touch(room, role, now)
    sync_room(room, now)
    return room, role


def api_start(code, body):
    now = now_ms()
    with rooms_lock:
        room, role = _room_for(code, body.get("p"), now)
        if role != "host":
            raise ApiError(403, "host_only", "Solo el anfitrión puede iniciar el duelo.")
        if not room["guest"]:
            raise ApiError(409, "no_guest", "Todavía no se ha unido tu rival.")
        if room["status"] != "lobby":
            return {"room": public_room(room, now)}
        start_in = body.get("startIn", 3600)
        try:
            start_in = int(start_in)
        except Exception:
            start_in = 3600
        start_in = max(2000, min(8000, start_in))
        reset_round(room)
        room["status"] = "countdown"
        room["startAt"] = now + start_in
        bump(room)
        return {"room": public_room(room, now)}


def api_progress(code, body):
    now = now_ms()
    with rooms_lock:
        room, role = _room_for(code, body.get("p"), now)
        sync_room(room, now)
        if room["status"] not in ("countdown", "racing"):
            return {"ok": True, "now": now}
        pr = room["progress"][role]
        if pr["finished"]:
            return {"ok": True, "now": now}
        total_safe = room["board"]["rows"] * room["board"]["cols"] - room["board"]["mines"]
        try:
            revealed = int(body.get("revealed", 0))
        except Exception:
            revealed = pr["revealed"]
        revealed = max(0, min(total_safe, revealed))
        if revealed > pr["revealed"]:
            pr["revealed"] = revealed
            bump(room)
        return {"ok": True, "now": now}


def api_finish(code, body):
    now = now_ms()
    with rooms_lock:
        room, role = _room_for(code, body.get("p"), now)
        if room["status"] == "finished":
            return {"room": public_room(room, now)}
        if room["status"] not in ("racing", "countdown"):
            raise ApiError(409, "not_racing", "La carrera no está en marcha.")
        pr = room["progress"][role]
        if pr["finished"]:
            return {"room": public_room(room, now)}
        if room["status"] == "countdown":
            # A finish before GO is not valid: treat as a loss (defensive).
            result = "lost"
        else:
            result = "won" if body.get("result") == "won" else "lost"
        total_safe = room["board"]["rows"] * room["board"]["cols"] - room["board"]["mines"]
        try:
            t = int(body.get("time", 0))
        except Exception:
            t = 0
        try:
            revealed = int(body.get("revealed", pr["revealed"]))
        except Exception:
            revealed = pr["revealed"]
        pr["finished"] = True
        pr["result"] = result
        pr["time"] = max(0, min(359999, t))
        pr["revealed"] = max(pr["revealed"], max(0, min(total_safe, revealed)))
        pr["alive"] = result != "lost"
        other = other_role(role)
        if result == "won":
            room["winner"] = role
            room["reason"] = "cleared"
        else:
            if room["guest"] is not None:
                room["winner"] = other
                room["reason"] = "mine"
            else:
                room["winner"] = None
                room["reason"] = "mine"
        room["status"] = "finished"
        bump(room)
        return {"room": public_room(room, now)}


def api_rematch(code, body):
    now = now_ms()
    with rooms_lock:
        room, role = _room_for(code, body.get("p"), now)
        if role != "host":
            raise ApiError(403, "host_only", "Solo el anfitrión puede iniciar la revancha.")
        if not room["guest"]:
            raise ApiError(409, "no_guest", "Tu rival ya no está en la sala.")
        board = validate_board(room["level"], body.get("board"))
        if not board:
            raise ApiError(400, "bad_board", "Tablero no válido.")
        start_in = body.get("startIn", 3800)
        try:
            start_in = int(start_in)
        except Exception:
            start_in = 3800
        start_in = max(2200, min(8000, start_in))
        room["board"] = board
        room["round"] += 1
        reset_round(room)
        room["status"] = "countdown"
        room["startAt"] = now + start_in
        bump(room)
        return {"room": public_room(room, now)}


def api_rematch_request(code, body):
    now = now_ms()
    with rooms_lock:
        room, role = _room_for(code, body.get("p"), now)
        if role != "guest":
            raise ApiError(403, "guest_only", "Solo el invitado puede pedir la revancha.")
        if room["status"] != "finished":
            return {"room": public_room(room, now)}
        if not room["rematchRequest"]:
            room["rematchRequest"] = True
            bump(room)
        return {"room": public_room(room, now)}


def api_leave(code, body):
    now = now_ms()
    with rooms_lock:
        room = rooms.get(code)
        if not room:
            return {"ok": True}
        role = role_of(room, body.get("p"))
        if not role:
            return {"ok": True}
        if role == "host":
            rooms.pop(code, None)
            return {"ok": True, "closed": True}
        room["guest"] = None
        reset_round(room)
        room["status"] = "lobby"
        room["startAt"] = 0
        bump(room)
        return {"ok": True}


def api_qr(text):
    if qrcode is None:
        raise ApiError(503, "no_qr", "QR no disponible en el servidor.")
    text = (text or "")[:400]
    if not text:
        raise ApiError(400, "bad_text", "Falta el texto.")
    if text not in qr_cache:
        if len(qr_cache) > 80:
            qr_cache.clear()
        img = qrcode.make(text, box_size=8, border=2)
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        qr_cache[text] = buf.getvalue()
    return qr_cache[text]


# ---------------- HTTP handler ----------------
class Handler(SimpleHTTPRequestHandler):
    server_version = "Buscaminas/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # -- helpers --
    def send_json(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            pass

    def send_png(self, data):
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        try:
            self.wfile.write(data)
        except Exception:
            pass

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except Exception:
            length = 0
        if length <= 0 or length > MAX_BODY:
            raise ApiError(400, "bad_body", "Cuerpo de petición no válido.")
        raw = self.rfile.read(length)
        try:
            body = json.loads(raw.decode("utf-8"))
        except Exception:
            raise ApiError(400, "bad_json", "JSON no válido.")
        if not isinstance(body, dict):
            raise ApiError(400, "bad_json", "JSON no válido.")
        return body

    def handle_api(self, method):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        try:
            if path == "/api/health" and method == "GET":
                return self.send_json(200, {"ok": True, "now": now_ms(), "qr": qrcode is not None})
            if path == "/api/qr" and method == "GET":
                return self.send_png(api_qr((qs.get("text") or [""])[0]))
            if path == "/api/room" and method == "POST":
                return self.send_json(200, api_create(self.read_json()))
            m = re.match(r"^/api/room/([A-Za-z]{4})(?:/(join|start|progress|finish|rematch|rematch-request|leave))?$", path)
            if not m:
                raise ApiError(404, "not_found", "Recurso no encontrado.")
            code = m.group(1).upper()
            action = m.group(2)
            if action is None and method == "GET":
                since = None
                if "rev" in qs:
                    try:
                        since = int(qs["rev"][0])
                    except Exception:
                        since = None
                return self.send_json(200, api_get(code, (qs.get("p") or [""])[0], since))
            if method != "POST":
                raise ApiError(405, "method", "Método no permitido.")
            body = self.read_json()
            if action == "join":
                return self.send_json(200, api_join(code, body))
            if action == "start":
                return self.send_json(200, api_start(code, body))
            if action == "progress":
                return self.send_json(200, api_progress(code, body))
            if action == "finish":
                return self.send_json(200, api_finish(code, body))
            if action == "rematch":
                return self.send_json(200, api_rematch(code, body))
            if action == "rematch-request":
                return self.send_json(200, api_rematch_request(code, body))
            if action == "leave":
                return self.send_json(200, api_leave(code, body))
            raise ApiError(404, "not_found", "Recurso no encontrado.")
        except ApiError as e:
            self.send_json(e.status, {"error": e.code, "message": e.message})
        except Exception as e:  # pragma: no cover
            self.send_json(500, {"error": "server", "message": "Error interno del servidor."})

    # -- verbs --
    def do_GET(self):
        if urlparse(self.path).path.startswith("/api/"):
            return self.handle_api("GET")
        return super().do_GET()

    def do_POST(self):
        if urlparse(self.path).path.startswith("/api/"):
            return self.handle_api("POST")
        self.send_error(405)

    def do_HEAD(self):
        if urlparse(self.path).path.startswith("/api/"):
            return self.handle_api("GET")
        return super().do_HEAD()

    def end_headers(self):
        path = urlparse(self.path).path
        self.send_header("X-Content-Type-Options", "nosniff")
        if not path.startswith("/api/"):
            if path.startswith("/assets/fonts/") or path.startswith("/assets/icons/"):
                self.send_header("Cache-Control", "public, max-age=86400")
            else:
                self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        return


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        import traceback
        log("request error from %s: %s" % (client_address, traceback.format_exc().splitlines()[-1]))


def main():
    Handler.extensions_map = dict(SimpleHTTPRequestHandler.extensions_map)
    Handler.extensions_map.update({
        ".webmanifest": "application/manifest+json",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".webp": "image/webp",
    })
    try:
        httpd = Server(("0.0.0.0", PORT), Handler)
    except OSError as e:
        log("ERROR al abrir el puerto %s: %s" % (PORT, e))
        raise
    log("iniciado pid=%s puerto=%s root=%s" % (os.getpid(), PORT, ROOT))
    print(f"Buscaminas server listening on http://0.0.0.0:{PORT} (root: {ROOT})", flush=True)
    try:
        httpd.serve_forever(poll_interval=0.4)
    except KeyboardInterrupt:
        pass
    except Exception as e:  # pragma: no cover
        log("serve_forever se detuvo por error: %r" % (e,))
        raise
    finally:
        httpd.server_close()
        log("detenido pid=%s" % os.getpid())


if __name__ == "__main__":
    main()
