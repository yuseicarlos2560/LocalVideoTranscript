import json
import math
import os
import re
import sys
import tempfile
import threading
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

PROJECT_DIR = Path(__file__).resolve().parent
NOTES_DIR = PROJECT_DIR / "notes"
VIDEOS_JSON = PROJECT_DIR / "videos.json"
NOTE_PATH_PATTERN = re.compile(r"^/api/notes/([A-Za-z0-9_-]{11})$")
PROGRESS_PATH_PATTERN = re.compile(r"^/api/videos/([A-Za-z0-9_-]{11})/progress$")
VIDEOS_LOCK = threading.Lock()


def validate_notes(payload):
    if not isinstance(payload, dict) or not isinstance(payload.get("notes"), dict):
        raise ValueError("Expected an object containing a notes object.")

    for note_id, note in payload["notes"].items():
        if not isinstance(note_id, str) or not note_id:
            raise ValueError("Each parent note must have a valid ID.")
        if not isinstance(note, dict):
            raise ValueError(f"Note {note_id} must be an object.")
        if not isinstance(note.get("content"), str) or not note["content"].strip():
            raise ValueError(f"Parent note {note_id} cannot be empty.")
        if not isinstance(note.get("child_notes"), list):
            raise ValueError(f"Note {note_id} must contain a child_notes list.")
        if any(not isinstance(child, str) or not child.strip() for child in note["child_notes"]):
            raise ValueError(f"Child notes in {note_id} cannot be empty.")


def validate_progress(payload):
    if not isinstance(payload, dict):
        raise ValueError("Expected a playback progress object.")
    current_time = payload.get("currentTime")
    if isinstance(current_time, bool) or not isinstance(current_time, (int, float)):
        raise ValueError("currentTime must be a number.")
    if not math.isfinite(current_time) or current_time < 0:
        raise ValueError("currentTime must be a finite, non-negative number.")


def atomic_write_json(destination, payload):
    temporary_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=destination.parent,
            prefix=f".{destination.stem}.",
            suffix=".tmp",
            delete=False,
        ) as temporary_file:
            temporary_path = Path(temporary_file.name)
            json.dump(payload, temporary_file, ensure_ascii=False, indent=2)
            temporary_file.write("\n")
        os.replace(temporary_path, destination)
    except OSError:
        if temporary_path and temporary_path.exists():
            temporary_path.unlink()
        raise


class NotesRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PROJECT_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self):
        content_length = int(self.headers.get("Content-Length", "0"))
        if content_length <= 0 or content_length > 1_000_000:
            raise ValueError("The request body is empty or too large.")
        return json.loads(self.rfile.read(content_length))

    def save_notes(self, video_id):
        try:
            payload = self.read_json_body()
            validate_notes(payload)
        except (ValueError, json.JSONDecodeError) as error:
            self.send_json(400, {"error": str(error)})
            return

        NOTES_DIR.mkdir(exist_ok=True)
        try:
            atomic_write_json(NOTES_DIR / f"{video_id}.json", payload)
        except OSError as error:
            self.send_json(500, {"error": f"Unable to save notes: {error}"})
            return

        self.send_json(200, {"saved": True})

    def save_progress(self, video_id):
        try:
            payload = self.read_json_body()
            validate_progress(payload)
        except (ValueError, json.JSONDecodeError) as error:
            self.send_json(400, {"error": str(error)})
            return

        current_time = round(float(payload["currentTime"]), 2)
        with VIDEOS_LOCK:
            try:
                database = json.loads(VIDEOS_JSON.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as error:
                self.send_json(500, {"error": f"Unable to read videos: {error}"})
                return

            selected_video = None
            for playlist in database.get("playlists", []):
                for video in playlist.get("videos", []):
                    if video.get("id") == video_id:
                        selected_video = video
                        break
                if selected_video:
                    break

            if not selected_video:
                self.send_json(404, {"error": "Video not found."})
                return

            selected_video["lastWatchedPosition"] = current_time
            selected_video["lastWatchedAt"] = datetime.now(timezone.utc).isoformat()

            try:
                atomic_write_json(VIDEOS_JSON, database)
            except OSError as error:
                self.send_json(500, {"error": f"Unable to save progress: {error}"})
                return

        self.send_json(200, {"saved": True, "currentTime": current_time})

    def do_PUT(self):
        path = urlparse(self.path).path
        note_match = NOTE_PATH_PATTERN.fullmatch(path)
        progress_match = PROGRESS_PATH_PATTERN.fullmatch(path)

        if note_match:
            self.save_notes(note_match.group(1))
        elif progress_match:
            self.save_progress(progress_match.group(1))
        else:
            self.send_json(404, {"error": "Unknown endpoint."})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    server = ThreadingHTTPServer(("127.0.0.1", port), NotesRequestHandler)
    print(f"Serving LocalVoiceTranscript at http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
