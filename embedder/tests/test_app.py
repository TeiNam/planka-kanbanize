"""임베딩 서버 HTTP 계약 테스트. 실제 모델 대신 가짜 인코더를 넣는다."""

import threading

import pytest
from fastapi.testclient import TestClient

import app as embedder

DIMS = embedder.DIMS


class FakeEncoder:
    def __init__(self):
        self.calls = []

    def encode(self, texts, is_query):
        self.calls.append((list(texts), is_query))
        # 질의는 길이와 무관하게 토큰 4개, 문서는 글자 수만큼 토큰을 흉내 낸다
        return [[[0.5] * DIMS] * (4 if is_query else len(text)) for text in texts]


def wait_loaded(app):
    assert app.state.loaded.wait(2)


@pytest.fixture
def encoder():
    return FakeEncoder()


@pytest.fixture
def client(encoder):
    app = embedder.create_app(lambda: encoder)
    with TestClient(app) as test_client:
        wait_loaded(app)
        yield test_client


def test_health_reports_model_after_load(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "model": embedder.MODEL_NAME,
        "revision": embedder.MODEL_REVISION,
        "dims": DIMS,
    }


def test_health_is_503_until_model_loads():
    release = threading.Event()

    def slow_loader():
        release.wait(2)
        return FakeEncoder()

    app = embedder.create_app(slow_loader)
    with TestClient(app) as test_client:
        assert test_client.get("/health").status_code == 503
        assert (
            test_client.post(
                "/embed", json={"kind": "query", "texts": ["가"]}
            ).status_code
            == 503
        )
        release.set()
        wait_loaded(app)
        assert test_client.get("/health").status_code == 200


def test_failed_load_keeps_503():
    def broken_loader():
        raise RuntimeError("모델 파일 없음")

    app = embedder.create_app(broken_loader)
    with TestClient(app) as test_client:
        wait_loaded(app)
        assert test_client.get("/health").status_code == 503


def test_embed_returns_token_vectors_per_text(client, encoder):
    response = client.post(
        "/embed", json={"kind": "document", "texts": ["배포", "회의록 정리"]}
    )

    assert response.status_code == 200
    body = response.json()
    assert body["model"] == embedder.MODEL_NAME
    assert body["revision"] == embedder.MODEL_REVISION
    assert [len(item) for item in body["embeddings"]] == [2, 6]
    assert {len(vector) for item in body["embeddings"] for vector in item} == {DIMS}
    assert encoder.calls == [(["배포", "회의록 정리"], False)]


def test_query_kind_encodes_as_query(client, encoder):
    client.post("/embed", json={"kind": "query", "texts": ["DB 마이그레이션 방법"]})

    assert encoder.calls == [(["DB 마이그레이션 방법"], True)]


@pytest.mark.parametrize(
    "payload",
    [
        {"kind": "summary", "texts": ["가"]},
        {"kind": "query", "texts": []},
        {"kind": "query", "texts": [""]},
        {"kind": "query"},
    ],
)
def test_invalid_request_is_422(client, payload):
    assert client.post("/embed", json=payload).status_code == 422


def test_too_many_texts_is_413(client):
    texts = ["가"] * (embedder.MAX_TEXTS + 1)

    assert (
        client.post("/embed", json={"kind": "document", "texts": texts}).status_code
        == 413
    )


def test_too_long_input_is_413(client):
    texts = ["가" * (embedder.MAX_TOTAL_CHARS + 1)]

    assert (
        client.post("/embed", json={"kind": "document", "texts": texts}).status_code
        == 413
    )
