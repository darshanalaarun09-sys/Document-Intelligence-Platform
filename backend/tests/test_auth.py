from __future__ import annotations

from datetime import timedelta

from app.core.security import create_purpose_token, verify_password
from app.models import User
from tests.conftest import auth_headers, register_user


def test_register_login_me(test_env):
    client = test_env["client"]
    data = register_user(client)
    token = data["access_token"]
    assert data["user"]["email"] == "alice@example.com"

    me = client.get("/api/auth/me", headers=auth_headers(token))
    assert me.status_code == 200
    assert me.json()["full_name"] == "Alice Test"

    login = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "Password123"})
    assert login.status_code == 200
    assert login.json()["access_token"]


def test_password_is_hashed_in_db(test_env):
    register_user(test_env["client"])
    with test_env["Session"]() as db:
        user = db.query(User).filter(User.email == "alice@example.com").one()
        assert user.hashed_password != "Password123"
        assert user.hashed_password.startswith("$2")
        assert verify_password("Password123", user.hashed_password)


def test_duplicate_email_rejected(test_env):
    client = test_env["client"]
    register_user(client)
    res = client.post(
        "/api/auth/register",
        json={"full_name": "Alice Two", "email": "alice@example.com", "password": "Password123"},
    )
    assert res.status_code == 409


def test_weak_password_rejected(test_env):
    client = test_env["client"]
    res = client.post(
        "/api/auth/register",
        json={"full_name": "Bob", "email": "bob@example.com", "password": "short"},
    )
    assert res.status_code == 422


def test_wrong_password_generic_error(test_env):
    client = test_env["client"]
    register_user(client)
    r1 = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "WrongPassword1"})
    r2 = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "WrongPassword1"})
    assert r1.status_code == 401
    assert r2.status_code == 401
    assert r1.json()["detail"] == r2.json()["detail"]


def test_login_lockout_after_repeated_failures(test_env):
    client = test_env["client"]
    register_user(client)
    for _ in range(5):
        r = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "BadPassword1"})
        assert r.status_code == 401
    locked = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "Password123"})
    assert locked.status_code == 429


def test_update_profile(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = client.patch("/api/auth/me", json={"full_name": "Alice Updated"}, headers=auth_headers(token))
    assert res.status_code == 200
    assert res.json()["full_name"] == "Alice Updated"


def test_change_password_revokes_old_tokens(test_env):
    client = test_env["client"]
    old_token = register_user(client)["access_token"]
    res = client.post(
        "/api/auth/change-password",
        json={"current_password": "Password123", "new_password": "NewPassword456"},
        headers=auth_headers(old_token),
    )
    assert res.status_code == 200
    new_token = res.json()["access_token"]

    assert client.get("/api/auth/me", headers=auth_headers(old_token)).status_code == 401
    assert client.get("/api/auth/me", headers=auth_headers(new_token)).status_code == 200


def test_purpose_tokens_cannot_be_used_as_login_tokens(test_env):
    client = test_env["client"]
    data = register_user(client)
    purpose_tok = create_purpose_token(data["user"]["id"], "verify_email", timedelta(hours=1))
    assert client.get("/api/auth/me", headers=auth_headers(purpose_tok)).status_code == 401


def test_missing_or_invalid_token_returns_401(test_env):
    client = test_env["client"]
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers=auth_headers("not-a-jwt")).status_code == 401


def test_auth_config_endpoint(test_env):
    res = test_env["client"].get("/api/auth/config")
    assert res.status_code == 200
    body = res.json()
    assert body["max_upload_mb"] == 10
    assert body["max_pdf_pages"] == 300
    assert body["max_docs_per_user"] == 25


def test_logout_endpoint(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = client.post("/api/auth/logout", headers=auth_headers(token))
    assert res.status_code == 200
