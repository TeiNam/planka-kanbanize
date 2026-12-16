# Planka 위키 의미 검색용 임베딩 사이드카. 모델은 빌드 때 받아 이미지에 굽고, 실행 중엔 인터넷을 쓰지 않는다
# uv 공식 이미지(Debian trixie slim + Python 3.14). Python 3.15 는 fast-plaid(PyLate 의존) wheel 이 없어 쓰지 못한다
FROM ghcr.io/astral-sh/uv:0.13.15-python3.14-trixie-slim

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv

WORKDIR /app

COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project

# 모델 리비전(Hugging Face commit)을 고정해 같은 태그면 같은 임베딩이 나오게 한다
ARG MODEL_REVISION=ff13f397c01e74eb5eb849b41ebd52c275fcb7c5
RUN /app/.venv/bin/python -c "from huggingface_hub import snapshot_download; snapshot_download('nlpai-lab/KURE-v2', revision='${MODEL_REVISION}', local_dir='/models/kure-v2')" \
  && rm -rf /root/.cache

COPY app.py ./

RUN useradd --system --uid 10001 --home-dir /tmp embedder
USER embedder

ENV EMBEDDER_MODEL_PATH=/models/kure-v2 \
    EMBEDDER_MODEL_REVISION=${MODEL_REVISION} \
    HF_HUB_OFFLINE=1 \
    TRANSFORMERS_OFFLINE=1 \
    HOME=/tmp

EXPOSE 8000

# 모델 로드가 끝나야 200 이라 start-period 를 넉넉히 둔다
HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=3 \
  CMD ["/app/.venv/bin/python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"]

CMD ["/app/.venv/bin/uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
