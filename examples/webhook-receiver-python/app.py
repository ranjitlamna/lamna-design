"""
Minimal HMAC-verifying webhook listener for Lamna (BI-X2).
  export LAMNA_WEBHOOK_SECRET=... && python app.py
"""

import hashlib
import hmac
import http.server
import os
import re
import json

SECRET = os.environ.get("LAMNA_WEBHOOK_SECRET", "replace-me").encode("utf-8")
PORT = int(os.environ.get("PORT", "8788"))


class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/hooks/lamna":
            self.send_error(404)
            return
        n = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(n)
        sig = self.headers.get("X-Lamna-Signature") or ""
        m = re.match(r"t=(\d+),v1=([0-9a-f]+)$", sig, re.I)
        if not m:
            self.send_error(400, "bad signature")
            return
        t, v1 = m.group(1), m.group(2)
        mac = hmac.new(SECRET, f"{t}.".encode("utf-8") + raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(mac, v1):
            self.send_error(401, "hmac mismatch")
            return
        print("OK", json.loads(raw.decode("utf-8")))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')


if __name__ == "__main__":
    httpd = http.server.HTTPServer(("", PORT), H)
    print(f"listening :{PORT} /hooks/lamna")
    httpd.serve_forever()
