"""
Verifies Google Sign-In ID tokens (the «credential» the Google button hands to the page).

The token is a JWT signed by Google: we check the signature against Google's public keys, that it was
issued for our Client ID, by Google, and is not expired. Only then do we trust the email in it.
"""

import jwt

from app.core.config import settings

GOOGLE_KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}

_jwks: jwt.PyJWKClient | None = None


class GoogleTokenError(Exception):
    pass


def _keys() -> jwt.PyJWKClient:
    global _jwks
    if _jwks is None:  # caches Google's keys between calls
        _jwks = jwt.PyJWKClient(GOOGLE_KEYS_URL, cache_keys=True, lifespan=3600)
    return _jwks


def verify_id_token(token: str) -> dict:
    """Returns the claims (email, name, picture, sub) or raises GoogleTokenError."""
    if not settings.GOOGLE_CLIENT_ID:
        raise GoogleTokenError("Вход через Google не настроен")
    try:
        key = _keys().get_signing_key_from_jwt(token)
        claims = jwt.decode(token, key.key, algorithms=["RS256"], audience=settings.GOOGLE_CLIENT_ID, leeway=30)
    except jwt.PyJWKClientError as exc:
        raise GoogleTokenError("Не удалось проверить вход через Google, попробуйте ещё раз") from exc
    except jwt.InvalidTokenError as exc:
        raise GoogleTokenError("Вход через Google не подтверждён") from exc
    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("Вход через Google не подтверждён")
    if not claims.get("email") or not claims.get("email_verified"):
        raise GoogleTokenError("Google не подтвердил email этого аккаунта")
    return claims
