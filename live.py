"""Launch the local HTTP server with the actual Supabase project."""
from server import Handler, launch_local

if __name__ == "__main__":
    launch_local("live", Handler)
