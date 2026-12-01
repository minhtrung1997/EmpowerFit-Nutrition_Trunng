"""OAuth resource server for a single coach's workspace."""

import os
from urllib.parse import urlsplit

import jwt

SCOPE = "empowerfit.coach"


class CoachOAuth:
    def __init__(self, issuer, jwks_url, subject, resource):
        for url in (issuer, jwks_url):
            parsed = urlsplit(url)
            if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
                raise ValueError("Configure HTTPS OAuth issuer and JWKS URLs.")
        self.issuer = issuer
        self.subject = subject
        self.resource = resource
        self.keys = jwt.PyJWKClient(jwks_url, timeout=5)

    @classmethod
    def from_env(cls, resource):
        settings = [os.getenv("EMPOWERFIT_OAUTH_" + name, "").strip()
                    for name in ("ISSUER", "JWKS_URL", "COACH_SUB")]
        if not any(settings):
            return None
        if not all(settings):
            raise ValueError("OAuth requires ISSUER, JWKS_URL and COACH_SUB.")
        return cls(*settings, resource)

    def accepts(self, token):
        try:
            header = jwt.get_unverified_header(token)
            if header.get("alg") != "RS256" or not isinstance(header.get("kid"), str):
                return False
            key = self.keys.get_signing_key(header["kid"]).key
            claims = jwt.decode(token, key, algorithms=["RS256"], issuer=self.issuer,
                                audience=self.resource, subject=self.subject,
                                options={"require": ["exp", "iss", "aud", "sub", "scope"]})
            return isinstance(claims["scope"], str) and SCOPE in claims["scope"].split()
        except jwt.PyJWTError:
            return False

    def metadata(self):
        return {"resource": self.resource, "authorization_servers": [self.issuer],
                "bearer_methods_supported": ["header"], "scopes_supported": [SCOPE]}
