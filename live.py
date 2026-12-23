"""Launch the local HTTP server with the actual Supabase project."""
import webbrowser
from server import local_server

if __name__ == "__main__":
    with local_server(0) as server:
        url = f"http://127.0.0.1:{server.server_port}/profile.html"
        print("EmpowerFit LIVE | Supabase writes are real | " + url + " | Ctrl+C to stop", flush=True)
        webbrowser.open(url)
        server.serve_forever()
