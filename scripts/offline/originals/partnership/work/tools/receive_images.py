import http.server, os, sys, re
DEST = sys.argv[1]; os.makedirs(DEST, exist_ok=True)
class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Methods','POST, OPTIONS'); self.send_header('Access-Control-Allow-Headers','Content-Type'); self.send_header('Access-Control-Allow-Private-Network','true')
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_POST(self):
        name = re.sub(r'[^A-Za-z0-9_.-]','_', self.path.strip('/')) or 'upload.bin'
        n = int(self.headers.get('Content-Length','0')); data = self.rfile.read(n)
        open(os.path.join(DEST,name),'wb').write(data)
        self.send_response(200); self._cors(); self.end_headers(); self.wfile.write(f'{name} {len(data)}'.encode())
    def log_message(self,*a): pass
http.server.HTTPServer(('127.0.0.1', 8765), H).serve_forever()
