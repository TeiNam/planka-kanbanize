# planka-embedder

위키 의미 검색용 임베딩 사이드카. [KURE-v2](https://huggingface.co/nlpai-lab/KURE-v2)
(ColBERT, 토큰마다 128차원 벡터)를 [PyLate](https://github.com/lightonai/pylate)로 돌린다.
모델은 이미지 빌드 때 받아 넣으므로 실행 중에는 인터넷이 필요 없다.

Planka 서버는 `WIKI_SEARCH_EMBEDDER_URL`(예: `http://embedder:8000`)로 이 서비스를 부른다.
비워 두면 위키 의미 검색만 꺼지고 나머지 기능은 그대로 동작한다.

## API

| 메서드 | 경로 | 설명 |
|---|---|---|
| `GET` | `/health` | 모델 로드 전 `503`, 로드 후 `200 {"model", "revision", "dims"}` |
| `POST` | `/embed` | `{"kind": "document" \| "query", "texts": ["..."]}` → `{"model", "revision", "embeddings"}` |

- `embeddings[i]` 는 `texts[i]` 의 토큰별 벡터 목록(`[토큰 수][128]`)이다. 질의(`query`)는 64토큰으로 맞춰진다.
- 한 요청에 텍스트 64개, 합계 400,000자까지. 넘으면 `413`, 형식이 틀리면 `422`.
- 요청은 한 번에 하나씩 처리한다(CPU 추론).

## 제약

- **linux/amd64 전용.** PyLate 가 쓰는 fast-plaid 가 linux aarch64 wheel 을 내놓지 않는다.
  Apple Silicon 에서는 에뮬레이션으로 돌아가 호출 한 번에 수십 초가 걸린다.
- **Python 3.14.** fast-plaid 에 3.15 wheel 이 없다.
- 메모리는 대략 700MiB 를 쓴다.

## 개발

```bash
cd embedder
uv sync                                   # 의존성 설치 (Linux 는 CPU 전용 torch)
uv run pytest -q                          # 가짜 인코더로 API 테스트
uvx ruff check . && uvx ruff format --check .
docker build --platform linux/amd64 -t planka-kanbanize-embedder:dev .
```

`main` 에 `embedder/**` 가 바뀌어 머지되면 `.github/workflows/embedder-publish.yml` 이
테스트 후 `ghcr.io/teinam/planka-kanbanize-embedder` 로 이미지를 올린다.
