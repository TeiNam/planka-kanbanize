"""Planka 위키 의미 검색용 KURE-v2(ColBERT) 임베딩 서버.

문서·질의를 토큰마다 128차원 벡터 배열로 돌려준다. Planka 서버만 내부망에서 부른다(인증 없음).
"""

import logging
import os
import threading
from collections.abc import Callable
from contextlib import asynccontextmanager
from typing import Annotated, Literal, Protocol

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, StringConstraints

MODEL_NAME = "nlpai-lab/KURE-v2"
MODEL_REVISION = os.environ.get(
    "EMBEDDER_MODEL_REVISION", "ff13f397c01e74eb5eb849b41ebd52c275fcb7c5"
)
MODEL_PATH = os.environ.get("EMBEDDER_MODEL_PATH", "/models/kure-v2")
DIMS = 128

# 한 요청이 메모리를 다 쓰지 않게 막는 상한. 위키 문서 한 편의 조각 수·길이를 넉넉히 덮는다
MAX_TEXTS = 64
MAX_TOTAL_CHARS = 400_000
BATCH_SIZE = 8

logger = logging.getLogger("planka-embedder")


class EmbedRequest(BaseModel):
    kind: Literal["document", "query"]
    texts: list[Annotated[str, StringConstraints(min_length=1)]] = Field(min_length=1)


class Encoder(Protocol):
    def encode(self, texts: list[str], is_query: bool) -> list[list[list[float]]]: ...


class PylateEncoder:
    """이미지에 구운 KURE-v2 를 CPU 로 돌린다. 질의·문서 접두어와 질의 확장은 PyLate 가 처리한다."""

    def __init__(self, path: str):
        from pylate import models  # 무거운 import 는 실제 로드 때만

        self.model = models.ColBERT(model_name_or_path=path, device="cpu")

    def encode(self, texts: list[str], is_query: bool) -> list[list[list[float]]]:
        outputs = self.model.encode(
            texts, is_query=is_query, batch_size=BATCH_SIZE, show_progress_bar=False
        )
        return [output.tolist() for output in outputs]


def create_app(load_encoder: Callable[[], Encoder]) -> FastAPI:
    """load_encoder 는 인코더를 만드는 함수. 기동을 막지 않게 백그라운드 스레드에서 부른다."""

    state: dict[str, Encoder | None] = {"encoder": None}
    # PyTorch 가 CPU 코어를 이미 나눠 쓰므로 요청은 한 번에 하나씩 돌린다
    encode_lock = threading.Lock()
    loaded = threading.Event()

    def load() -> None:
        try:
            state["encoder"] = load_encoder()
            logger.info("model loaded: %s@%s", MODEL_NAME, MODEL_REVISION)
        except Exception:  # 로드 실패는 health 503 으로 드러나고 로그에 남긴다
            logger.exception("model load failed")
        finally:
            loaded.set()

    @asynccontextmanager
    async def lifespan(_app):
        threading.Thread(target=load, name="model-loader", daemon=True).start()
        yield

    app = FastAPI(title="planka-embedder", lifespan=lifespan)
    app.state.loaded = loaded

    def require_encoder() -> Encoder:
        encoder = state["encoder"]
        if encoder is None:
            raise HTTPException(status_code=503, detail="model not loaded")
        return encoder

    @app.get("/health")
    def health() -> dict:
        require_encoder()
        return {"model": MODEL_NAME, "revision": MODEL_REVISION, "dims": DIMS}

    # async 가 아닌 def 라 FastAPI 가 스레드풀에서 돌려 이벤트 루프를 막지 않는다
    @app.post("/embed")
    def embed(request: EmbedRequest) -> dict:
        encoder = require_encoder()

        if (
            len(request.texts) > MAX_TEXTS
            or sum(map(len, request.texts)) > MAX_TOTAL_CHARS
        ):
            raise HTTPException(status_code=413, detail="too many or too long texts")

        with encode_lock:
            embeddings = encoder.encode(request.texts, is_query=request.kind == "query")

        return {
            "model": MODEL_NAME,
            "revision": MODEL_REVISION,
            "embeddings": embeddings,
        }

    return app


logging.basicConfig(level=logging.INFO)
app = create_app(lambda: PylateEncoder(MODEL_PATH))
