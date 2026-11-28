"""Tests for auth hardening: refresh token rotation/revoke + token helpers."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from src.auth.security import (
    create_email_token,
    decode_token,
    hash_token,
)


# ---- Fixtures ----

@pytest.fixture(autouse=True)
def monkeypatch_env(monkeypatch):
    """Force open registration and patch all repos to use in-memory user_repo."""
    monkeypatch.setenv("OPEN_REGISTRATION", "1")
    monkeypatch.setenv("JWT_SECRET", "test-secret-1234567890-1234567890")
    from src.config import reset_settings
    reset_settings()
    yield


@pytest.fixture
def user_repo():
    """Repo trên đúng file DB mà app dùng (DATABASE_PATH do conftest đặt theo từng test)."""
    from src.api.deps import user_repo as make_user_repo

    return make_user_repo()


@pytest.fixture
def client(user_repo):
    """Test client dùng app thật; repo lấy qua Depends nên không cần patch module."""
    from src.app import app

    return TestClient(app)


def _register(client, username="kien", password="matkhau123", email=None):
    """Helper: register, return access token. Không gửi email xác minh trong tests
    (SMTP chưa bật) — để riêng test_email_verification_flow kiểm tra gửi thật."""
    payload = {"username": username, "password": password}
    if email is not None:
        payload["email"] = email
    r = client.post("/auth/register", json=payload)
    assert r.status_code in (200, 201), r.text
    return r.json()["access_token"]


def _login(client, username="kien", password="matkhau123"):
    """Helper: login, return access token."""
    r = client.post("/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"]


# ---- Tests: Email verification ----


def test_refresh_token_rotation(client, user_repo):
    """Login -> refresh -> new access + refresh tokens -> old refresh invalid."""
    access = _register(client)

    # Create a refresh token manually in DB for this user.
    user = user_repo.get_by_username("kien")
    jti = "test-jti-1"
    expires_at = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    user_repo.store_refresh_token(jti, user.id, expires_at)

    # Build refresh token JWT.
    from src.auth.security import create_refresh_token
    refresh_tok = create_refresh_token(user.id, jti)

    # Refresh.
    r = client.post("/auth/refresh", json={"refresh_token": refresh_tok})
    assert r.status_code == 200
    data = r.json()
    new_access = data["access_token"]
    new_refresh = data["refresh_token"]

    # New access token is valid.
    assert decode_token(new_access) == user.id

    # Old refresh token is revoked (decode old refresh token JWT, get jti, check DB).
    old_decoded = __import__("src.auth.security", fromlist=["decode_refresh_token"]).decode_refresh_token(refresh_tok)
    assert old_decoded is not None
    old_jti = old_decoded[1]
    assert user_repo.is_refresh_token_valid(old_jti) is None


def test_revoke_invalidates_token(client, user_repo):
    """Create refresh token -> revoke it -> refresh fails."""
    access = _register(client)
    user = user_repo.get_by_username("kien")
    jti = "test-jti-2"
    expires_at = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    user_repo.store_refresh_token(jti, user.id, expires_at)

    from src.auth.security import create_refresh_token
    refresh_tok = create_refresh_token(user.id, jti)

    # Revoke.
    r = client.post("/auth/revoke", json={"refresh_token": refresh_tok})
    assert r.status_code == 200

    # Refresh should now fail.
    r = client.post("/auth/refresh", json={"refresh_token": refresh_tok})
    assert r.status_code == 401


def test_hash_token_is_sha256():
    """hash_token returns a 64-char hex string."""
    h = hash_token("some-token")
    assert len(h) == 64
    assert all(c in "0123456789abcdef" for c in h)


def test_create_email_token_is_unique():
    """create_email_token returns unique values."""
    t1 = create_email_token()
    t2 = create_email_token()
    assert t1 != t2
    assert len(t1) > 20
