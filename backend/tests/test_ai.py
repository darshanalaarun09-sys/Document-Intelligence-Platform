from __future__ import annotations

from tests.conftest import auth_headers, make_pdf_bytes, register_user


def _upload_ready(client, token, pages, name="doc.pdf") -> int:
    res = client.post(
        "/api/documents",
        files={"file": (name, make_pdf_bytes(pages), "application/pdf")},
        headers=auth_headers(token),
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_chat_answers_grounded_with_sources_and_injection_guard(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload_ready(
        client,
        token,
        [
            "Page one covers neural networks and backpropagation.",
            "Page two discusses photosynthesis in chloroplasts and sunlight absorption.",
        ],
    )
    res = client.post(
        f"/api/documents/{doc_id}/chat",
        json={"question": "What happens during photosynthesis in chloroplasts?"},
        headers=auth_headers(token),
    )
    assert res.status_code == 200
    body = res.json()
    assert body["found"] is True
    assert len(body["assistant_message"]["sources"]) >= 1
    assert body["assistant_message"]["sources"][0]["page_start"] == 2

    # Verify prompt-injection boundary markers are present
    last_call = test_env["llm"].calls[-1]
    assert "<excerpts>" in last_call["user"]
    assert "untrusted" in last_call["system"].lower()


def test_chat_admits_when_answer_not_in_document(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload_ready(client, token, ["This document only talks about astronomy and galaxies."])
    test_env["llm"].queue({"found": False, "answer": "", "sources": []})

    res = client.post(
        f"/api/documents/{doc_id}/chat",
        json={"question": "What is the capital of France?"},
        headers=auth_headers(token),
    )
    assert res.status_code == 200
    assert res.json()["found"] is False
    assert res.json()["assistant_message"]["sources"] == []


def test_summary_generate_cache_regenerate_and_history(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload_ready(client, token, ["A short study note on operating systems and virtual memory."])

    first = client.post(f"/api/documents/{doc_id}/summary", json={"regenerate": False}, headers=auth_headers(token))
    assert first.status_code == 200
    calls_after_first = len(test_env["llm"].calls)

    # Cached call should not hit LLM
    cached = client.post(f"/api/documents/{doc_id}/summary", json={"regenerate": False}, headers=auth_headers(token))
    assert cached.status_code == 200
    assert cached.json()["id"] == first.json()["id"]
    assert len(test_env["llm"].calls) == calls_after_first

    # Regenerate creates a new history entry
    regen = client.post(f"/api/documents/{doc_id}/summary", json={"regenerate": True}, headers=auth_headers(token))
    assert regen.status_code == 200
    assert regen.json()["id"] != first.json()["id"]

    hist = client.get(f"/api/documents/{doc_id}/summaries", headers=auth_headers(token))
    assert hist.status_code == 200
    assert len(hist.json()) == 2


def test_long_document_uses_map_reduce_and_partial_flag(test_env, monkeypatch):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    monkeypatch.setattr(test_env["settings"], "summary_single_pass_chars", 200)
    monkeypatch.setattr(test_env["settings"], "summary_section_chars", 180)
    monkeypatch.setattr(test_env["settings"], "summary_max_sections", 2)

    long_pages = [f"Section {i}: " + ("Distributed systems require consensus protocols. " * 6) for i in range(1, 6)]
    doc_id = _upload_ready(client, token, long_pages, "long.pdf")

    res = client.post(f"/api/documents/{doc_id}/summary", json={"regenerate": True}, headers=auth_headers(token))
    assert res.status_code == 200
    assert res.json()["partial"] is True
    assert res.json()["sections_summarised"] == 2


def test_quiz_creation_hides_answers_and_scoring_works(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload_ready(client, token, ["Quiz document about Python, FastAPI, pgvector, and FastEmbed."])

    created = client.post(
        f"/api/documents/{doc_id}/quizzes",
        json={"num_questions": 3, "difficulty": "hard"},
        headers=auth_headers(token),
    )
    assert created.status_code == 201
    quiz = created.json()
    assert len(quiz["questions"]) == 3
    for q in quiz["questions"]:
        assert len(q["options"]) == 4
        assert "correct_index" not in q
        assert "explanation" not in q

    submit = client.post(
        f"/api/quizzes/{quiz['id']}/submit",
        json={"answers": [{"question_id": q["id"], "selected_index": 0} for q in quiz["questions"]]},
        headers=auth_headers(token),
    )
    assert submit.status_code == 201
    attempt = submit.json()
    assert attempt["total"] == 3
    assert len(attempt["results"]) == 3
    assert "correct_index" in attempt["results"][0]
    assert "explanation" in attempt["results"][0]

    history = client.get("/api/attempts", headers=auth_headers(token))
    assert history.status_code == 200
    assert len(history.json()) == 1


def test_ai_rate_limit_per_user(test_env, monkeypatch):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload_ready(client, token, ["Rate limit test PDF."])

    from app import deps

    monkeypatch.setattr(deps.ai_limiter, "max_events", 1)
    r1 = client.post(f"/api/documents/{doc_id}/chat", json={"question": "First?"}, headers=auth_headers(token))
    r2 = client.post(f"/api/documents/{doc_id}/chat", json={"question": "Second?"}, headers=auth_headers(token))
    assert r1.status_code == 200
    assert r2.status_code == 429
