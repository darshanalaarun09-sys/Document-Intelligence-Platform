from __future__ import annotations

from app.models import Chunk, Document
from app.services.storage import StorageError
from tests.conftest import auth_headers, make_blank_pdf_bytes, make_pdf_bytes, register_user


def _upload(client, token, filename="notes.pdf", data=None):
    payload = data if data is not None else make_pdf_bytes(["Page one discusses vector search and embeddings."])
    return client.post(
        "/api/documents",
        files={"file": (filename, payload, "application/pdf")},
        headers=auth_headers(token),
    )


def test_upload_extracts_text_chunks_and_embeds(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    pdf = make_pdf_bytes(
        [
            "Page one explains Retrieval-Augmented Generation and pgvector cosine distance.",
            "Page two covers FastEmbed with BAAI/bge-small-en-v1.5 384-dimensional vectors.",
        ]
    )
    res = _upload(client, token, "rag.pdf", pdf)
    assert res.status_code == 201, res.text
    doc_id = res.json()["id"]

    detail = client.get(f"/api/documents/{doc_id}", headers=auth_headers(token))
    assert detail.status_code == 200
    assert detail.json()["status"] == "ready"
    assert detail.json()["chunk_count"] >= 1


def test_list_and_detail_and_download_roundtrip(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    pdf = make_pdf_bytes(["Hello download test."])
    doc_id = _upload(client, token, "download.pdf", pdf).json()["id"]

    docs = client.get("/api/documents", headers=auth_headers(token))
    assert docs.status_code == 200
    assert len(docs.json()) == 1

    dl = client.get(f"/api/documents/{doc_id}/file", headers=auth_headers(token))
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "application/pdf"
    assert dl.content.startswith(b"%PDF-")


def test_rejects_non_pdf_extension(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = _upload(client, token, "notes.txt", b"hello")
    assert res.status_code == 415


def test_rejects_fake_pdf_with_pdf_extension(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = _upload(client, token, "fake.pdf", b"not actually a pdf")
    assert res.status_code == 422


def test_rejects_empty_file(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = _upload(client, token, "empty.pdf", b"")
    assert res.status_code == 400


def test_rejects_image_only_pdf_without_text(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = _upload(client, token, "scan.pdf", make_blank_pdf_bytes())
    assert res.status_code == 422
    assert "ocr" in res.json()["detail"].lower() or "image" in res.json()["detail"].lower()


def test_rejects_oversize(test_env, monkeypatch):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    monkeypatch.setattr(test_env["settings"], "max_upload_mb", 1)
    big = b"%PDF-1.4" + b"0" * (1024 * 1024 + 10)
    res = _upload(client, token, "big.pdf", big)
    assert res.status_code == 413


def test_filename_is_sanitised_and_storage_path_is_random(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    res = _upload(client, token, "../../evil/secret.pdf")
    assert res.status_code == 201
    doc_id = res.json()["id"]
    with test_env["Session"]() as db:
        doc = db.get(Document, doc_id)
        assert "evil" not in doc.storage_path
        assert ".." not in doc.storage_path


def test_document_limit_enforced(test_env, monkeypatch):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    monkeypatch.setattr(test_env["settings"], "max_docs_per_user", 1)
    assert _upload(client, token, "one.pdf").status_code == 201
    assert _upload(client, token, "two.pdf").status_code == 409


def test_delete_removes_everything(test_env):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload(client, token, "del.pdf").json()["id"]

    res = client.delete(f"/api/documents/{doc_id}", headers=auth_headers(token))
    assert res.status_code == 204
    assert client.get(f"/api/documents/{doc_id}", headers=auth_headers(token)).status_code == 404
    with test_env["Session"]() as db:
        assert db.query(Chunk).filter(Chunk.document_id == doc_id).count() == 0


def test_delete_keeps_row_when_storage_fails(test_env, monkeypatch):
    client = test_env["client"]
    token = register_user(client)["access_token"]
    doc_id = _upload(client, token, "keep.pdf").json()["id"]

    def _boom(_path):
        raise StorageError("File storage is unavailable.")

    monkeypatch.setattr(test_env["storage"], "delete", _boom)
    res = client.delete(f"/api/documents/{doc_id}", headers=auth_headers(token))
    assert res.status_code == 502
    assert client.get(f"/api/documents/{doc_id}", headers=auth_headers(token)).status_code == 200


def test_user_data_isolation(test_env):
    client = test_env["client"]
    t1 = register_user(client, "Alice", "alice@example.com")["access_token"]
    t2 = register_user(client, "Bob", "bob@example.com")["access_token"]
    doc_id = _upload(client, t1, "private.pdf").json()["id"]

    assert client.get(f"/api/documents/{doc_id}", headers=auth_headers(t2)).status_code == 404
    assert client.delete(f"/api/documents/{doc_id}", headers=auth_headers(t2)).status_code == 404
    assert client.get(f"/api/documents/{doc_id}/file", headers=auth_headers(t2)).status_code == 404
