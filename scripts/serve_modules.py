#!/usr/bin/env python3
"""Serve locally built module assets behind the Vite development proxy."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "modules"


class Assets(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        parts = unquote(urlsplit(path).path).split("/")
        if len(parts) < 5 or parts[1] != "modules":
            return str(ROOT / ".not-found")
        folder = (ROOT / parts[2] / "web/dist").resolve()
        target = (folder / "/".join(parts[4:])).resolve()
        if not folder.is_relative_to(ROOT) or not target.is_relative_to(folder):
            return str(ROOT / ".not-found")
        return str(target)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class ModuleServer(ThreadingHTTPServer):
    # prohlizec a vite proxy nacitaji mnoho souboru soubezne
    request_queue_size = 128


if __name__ == "__main__":
    ModuleServer(("127.0.0.1", 8080), Assets).serve_forever()
