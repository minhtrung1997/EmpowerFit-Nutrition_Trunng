#!/usr/bin/env python3
"""Static app server and Vietnamese food API proxy, with optional MCP support."""

import http.server
import json
import os
import urllib.parse
import urllib.request
from urllib.parse import parse_qs, urlparse


def fetch_vn_food(name, page):
    query = urllib.parse.urlencode({"page": page, "pageSize": 8, "name": name})
    url = f"https://viendinhduong.vn/api/fe/tool/getPageFoodData?{query}"
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(request, timeout=5) as response:
        return response.read()


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith('/api/vn-food?'):
            query = parse_qs(urlparse(self.path).query)
            name = query.get('name', [''])[0]
            page = query.get('page', ['1'])[0]
            try:
                data = fetch_vn_food(name, page)
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(data)
            except OSError as error:
                self.send_response(502)
                self.end_headers()
                self.wfile.write(json.dumps({'error': str(error)}).encode())
        else:
            super().do_GET()


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8000))
    if os.environ.get("EMPOWERFIT_MCP_TOKEN") or any(k.startswith("EMPOWERFIT_OAUTH_") for k in os.environ):
        import uvicorn

        from empowerfit_mcp.web import create_app

        host = "0.0.0.0" if os.environ.get("DYNO") else "127.0.0.1"
        uvicorn.run(create_app(fetch_vn_food, port), host=host, port=port, access_log=False)
    else:
        http.server.HTTPServer(('', port), Handler).serve_forever()
