from __future__ import annotations

from tests.conftest import auth_headers, make_pdf_bytes, register_user


def test_register_sends_verification_and_link_verifies(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    verify_tok = test_env["email"].last_token()

    res = client.post("/api/auth/verify-email", json={"token": verify_tok})
    assert res.status_code == 200
    me = client.get("/api/auth/me", headers=auth_headers(token)).json()
    assert me["email_verified"] is True


def test_forgot_and_reset_password_full_flow(test_env):
    client = test_env["client"]
    old_token = register_user(client)["access_token"]

    req = client.post("/api/auth/forgot-password", json={"email": "alice@example.com"})
    assert req.status_code == 200
    reset_tok = test_env["email"].last_token()

    reset = client.post(
        "/api/auth/reset-password",
        json={"token": reset_tok, "new_password": "ResetPassword99"},
    )
    assert reset.status_code == 200

    # Reuse must fail (single-use fingerprint)
    reuse = client.post(
        "/api/auth/reset-password",
        json={"token": reset_tok, "new_password": "AnotherPassword99"},
    )
    assert reuse.status_code == 400

    # Old session token revoked
    assert client.get("/api/auth/me", headers=auth_headers(old_token)).status_code == 401

    # New password works
    login = client.post("/api/auth/login", json={"email": "alice@example.com", "password": "ResetPassword99"})
    assert login.status_code == 200


def test_forgot_password_does_not_reveal_whether_account_exists(test_env):
    client = test_env["client"]
    register_user(client)
    r1 = client.post("/api/auth/forgot-password", json={"email": "alice@example.com"})
    r2 = client.post("/api/auth/forgot-password", json={"email": "missing@example.com"})
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["message"] == r2.json()["message"]


def test_activity_log_filter_pagination_and_usage(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    pdf = make_pdf_bytes(["Sample text for usage and activity testing."])
    up = client.post(
        "/api/documents",
        files={"file": ("study.pdf", pdf, "application/pdf")},
        headers=auth_headers(token),
    )
    assert up.status_code == 201

    usage = client.get("/api/auth/usage", headers=auth_headers(token))
    assert usage.status_code == 200
    assert usage.json()["documents_used"] == 1

    act = client.get("/api/activity?category=uploads&page=1&page_size=10", headers=auth_headers(token))
    assert act.status_code == 200
    assert act.json()["total"] == 1
    assert act.json()["items"][0]["type"] == "upload"


def test_dashboard_statistics(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    pdf = make_pdf_bytes(["Dashboard stats test document about transformers and attention."])
    doc_id = client.post(
        "/api/documents",
        files={"file": ("ml.pdf", pdf, "application/pdf")},
        headers=auth_headers(token),
    ).json()["id"]

    client.post(f"/api/documents/{doc_id}/summary", json={}, headers=auth_headers(token))
    client.post(f"/api/documents/{doc_id}/chat", json={"question": "What is this about?"}, headers=auth_headers(token))
    quiz = client.post(
        f"/api/documents/{doc_id}/quizzes",
        json={"num_questions": 3, "difficulty": "medium"},
        headers=auth_headers(token),
    ).json()
    client.post(
        f"/api/quizzes/{quiz['id']}/submit",
        json={"answers": [{"question_id": q["id"], "selected_index": 0} for q in quiz["questions"]]},
        headers=auth_headers(token),
    )

    dash = client.get("/api/dashboard", headers=auth_headers(token))
    assert dash.status_code == 200
    d = dash.json()
    assert d["documents_count"] == 1
    assert d["ready_documents_count"] == 1
    assert d["summaries_count"] == 1
    assert d["conversations_count"] == 1
    assert d["questions_asked_count"] == 1
    assert d["quizzes_count"] == 1
    assert d["attempts_count"] == 1
    assert len(d["recent_activity"]) >= 4
