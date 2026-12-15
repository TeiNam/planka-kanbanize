# Planka MCP

![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-yellow.svg)
![MCP SDK](https://img.shields.io/badge/MCP%20SDK-1.32-000000.svg)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-CI/CD-2088FF.svg)
![License](https://img.shields.io/badge/License-PLANKA%20Community-blue.svg)

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/teinam)

Claude Code 같은 MCP 클라이언트가 API 키로 Planka 를 조작하게 해 주는 stdio MCP 서버다. 보드 읽기, 카드 만들기·옮기기, 댓글은 전용 도구로 하고, 나머지 REST 엔드포인트 135개는 목록과 범용 호출 도구로 부른다.

## Quick Start

Node 20.3 이상, 실행 중인 Planka(기본 `http://localhost:1337`), 에이전트용 API 키가 필요하다. 키 발급 방법은 아래 [API 키 발급](#api-키-발급)에 있다.
레포 루트에서 의존성을 설치하고 진입점의 절대 경로를 확인한다.

```bash
npm install --prefix mcp
echo "$PWD/mcp/src/index.js"
```

에이전트가 일할 레포 루트에 `.mcp.json` 을 만든다. `args` 에는 위에서 찍힌 경로를 넣는다.

```json
{
  "mcpServers": {
    "planka": {
      "command": "node",
      "args": ["/path/to/planka/mcp/src/index.js"],
      "env": {
        "PLANKA_URL": "${PLANKA_URL:-http://localhost:1337}",
        "PLANKA_API_KEY": "${PLANKA_API_KEY}"
      }
    }
  }
}
```

Claude Code 는 서버를 띄울 때 `${…}` 자리를 자기 환경변수 값으로 채운다. 그래서 키는 Claude Code 를 실행하는 셸의 `PLANKA_API_KEY` 에만 두고, 이 파일과 명령행에는 남기지 않는다.

Claude Code 에서 `planka_list_endpoints` 를 `github-link` 로 거르면 이렇게 나온다.

```text
POST /api/boards/:id/github-link — Link board to GitHub repository (boards/link-github)
DELETE /api/boards/:id/github-link — Unlink board from GitHub repository (boards/unlink-github)
```

## API 키 발급

키를 가진 쪽은 **그 키 주인의 권한을 그대로** 갖는다. 에이전트 전용 사용자를 따로 만들고, 그 사용자를 다룰 보드에만 넣는다.

1. 관리자로 로그인 → **관리** → **사용자들** → **사용자 추가**로 에이전트 사용자를 만든다. 역할은 보드 사용자로 둔다.
2. 보드 멤버 설정에서 그 사용자를 편집자로 넣는다.
3. **관리** → **사용자들**에서 그 사용자의 메뉴를 열고 **API 키** → **API 키 생성**을 누른다. 키는 이때 한 번만 보인다.

API 로도 발급할 수 있다. 관리자 전용 `POST /api/users/:id/api-key` 를 부르면 응답의 `included.apiKey` 에 키가 담긴다.

## 도구

| 도구 | 하는 일 | 데이터 변경 |
|------|---------|-------------|
| `planka_list_projects` | 보이는 프로젝트와 그 보드 목록 | 없음 |
| `planka_get_board` | 보드 요약: 연결된 GitHub 저장소와 동기화 오류(`githubSyncError`), 리스트(종류 포함), 카드(GitHub 이슈 번호·상태), 라벨 | 없음 |
| `planka_create_card` | 리스트 맨 위에 카드를 만든다. GitHub 에 연결된 보드면 이슈 번호를 최대 15초 기다려 함께 돌려준다 | 있음 |
| `planka_update_card` | 이름·설명·마감일을 고치거나 같은 보드의 다른 리스트로 옮긴다(위치를 안 주면 맨 위). 완료 리스트로 옮기면 연결된 이슈도 닫힌다(보드 동기화가 멈춰 있으면 닫히지 않는다) | 있음 |
| `planka_add_comment` | 카드에 댓글을 단다 | 있음 |
| `planka_list_endpoints` | 모든 REST 엔드포인트(메서드·경로·요약)를 검색어로 거른다 | 없음 |
| `planka_request` | 목록의 어떤 엔드포인트든 부른다. 지우는 동작도 가능하다(`destructiveHint`) | 있을 수 있음 |

`planka_create_card` 결과의 모양은 다음과 같다. 값은 예시다.

```json
{
  "card": { "id": "1930…", "name": "로그 오류 처리 개선", "listId": "1930…", "dueDate": null,
            "githubIssue": { "number": 3, "state": "open", "pending": false } },
  "githubIssue": { "repository": "owner/repo", "number": 3, "state": "open",
                   "url": "https://github.com/owner/repo/issues/3" }
}
```

이슈가 15초 안에 생기지 않으면 `githubIssue` 는 `null` 이고 `note` 로 나중에 확인하는 방법을 알려 준다. 15초는 보드 연결을 확인하는 조회부터 세고(카드를 다시 읽는 요청 시간 포함), 15초가 되면 진행 중인 조회도 끊는다.
보드가 연결돼 있지 않거나 서버에 GitHub 동기화 토큰(`GITHUB_SYNC_TOKEN` 또는 관리 화면에서 넣은 값)이 없으면 기다리지 않고 바로 돌려준다. 보드의 GitHub 동기화가 멈춰 있을 때(`githubSyncError`, 예: 저장소 보관·토큰 만료)도 기다리지 않고 `note` 에 그 오류를 담는다.

### 에이전트 작업 흐름 예

1. 코드·로그를 분석해 찾은 개선점을 `planka_create_card` 로 등록하고 저장소 `owner/repo` 와 이슈 번호 `N` 을 받는다.
2. 작업을 시작하면 `planka_update_card` 로 진행 리스트로 옮기고, `planka_add_comment` 로 경과를 남긴다.
3. PR 본문에 `Closes owner/repo#N` 을 쓴다. 저장소를 빼고 `#N` 만 쓰면 PR 이 올라간 저장소의 이슈를 가리키므로, 보드에 연결된 저장소와 다른 저장소의 PR 에서는 이슈가 닫히지 않는다. PR 이 기본 브랜치에 머지되면 이슈가 닫히고, 5분 주기 동기화가 카드를 완료 리스트로 옮긴다.

## 환경변수

| 이름 | 기본값 | 설명 |
|------|--------|------|
| `PLANKA_API_KEY` | (필수) | 없으면 안내를 남기고 종료 코드 1 로 끝난다 |
| `PLANKA_URL` | `http://localhost:1337` | Planka 주소. 하위 경로 배포(`https://example.com/planka`)도 된다. 계정 정보·쿼리·조각이 붙은 주소는 거부하고, 끝에 붙은 빈 `?`·`#` 는 버린다 |

## 보안

- 키는 `X-Api-Key` 헤더로만 보낸다. 도구 결과, 오류 메시지, 로그에는 넣지 않는다. 네트워크 오류는 원인 코드(`ECONNREFUSED` 등)만 옮긴다. 응답에 키가 되돌아오면(요청 헤더를 비추는 프록시 등) `[REDACTED]` 로 가린다.
- `PLANKA_URL` 이 로컬(`localhost`·`127.x`·`[::1]`)이 아닌 곳을 `http` 로 가리키면 키가 암호화 없이 네트워크를 지나므로, 시작할 때 stderr 에 경고를 남긴다. 사설망 배포처럼 일부러 쓰는 경우가 있어 막지는 않는다.
- 키를 `claude mcp add -e PLANKA_API_KEY=…` 나 `.mcp.json` 에 값 그대로 적으면 셸 기록·프로세스 목록·설정 파일에 평문으로 남는다. Quick Start 처럼 `${PLANKA_API_KEY}` 로 적는다. 키가 새면 관리 화면에서 다시 만들거나 지운다.
- `planka_request` 의 경로는 `/api/` 로 시작해야 한다. `..`(인코딩된 `%2e%2e` 포함), `//`, `\`, `?`, `#`, 제어문자가 있으면 요청 전에 거부한다. 쿼리는 `query` 객체로 따로 받는다.
- 메서드는 GET·POST·PATCH·PUT·DELETE 만 받고, 요청마다 15초 제한이 있다. GET 에는 본문을 줄 수 없다(값은 `query` 로).
- 쓰기 요청(POST·PATCH·PUT·DELETE)이 제한 시간에 걸리거나 응답 도중 끊기거나 5xx(게이트웨이 시간 초과 등)를 받으면 서버에 이미 반영됐을 수 있다고 오류에 적는다. 성공 상태(2xx)를 받았는데 본문이 JSON 이 아니거나 너무 깊게 중첩돼 읽지 못한 경우, 카드·댓글 도구가 받은 응답에 결과(`item`)나 그 id 가 없는 경우도 같다. 다시 보내기 전에 읽어서 확인한다. 연결이 거부된 경우(`ECONNREFUSED` 등)는 보내지 않은 것이므로 이 안내가 붙지 않는다.
- MCP 클라이언트가 도구 호출을 취소하면 진행 중인 요청을 끊고, 아직 보내지 않은 요청은 보내지 않는다.

## 제한

- 엔드포인트 목록은 시작할 때 이 레포의 `server/config/routes.js` 와 컨트롤러 `@swagger` 요약을 읽어 만든다. 그래서 `mcp/` 를 레포 밖으로 옮기면 `planka_list_endpoints` 는 오류를 돌려준다. 나머지 도구는 그대로 동작한다.
- 컨트롤러에 `@swagger` 가 없는 엔드포인트 33개(스윔레인, 서비스 클래스, 캘린더 일정 등)는 요약 없이 action 이름만 나온다.
- 본문은 JSON 만 보낸다. 파일 업로드와 실시간 이벤트(웹소켓)는 지원하지 않는다.
- 응답이 JSON 이 아니면(웹 페이지 등) `not a Planka API response` 오류를 낸다. 대개 `PLANKA_URL` 이 Planka API 서버를 가리키지 않는 경우다.
- 수천 단으로 중첩된 응답은 다시 직렬화하지 못해 `nested too deeply` 오류를 낼 수 있다(Node 24 이하는 늘, Node 25 이후도 값 모양에 따라. 숫자 키나 키가 아주 많은 객체가 섞이면). Planka API 응답은 이렇게 깊지 않다.
- 도구 결과가 100,000자를 넘으면 앞부분만 돌려주고 잘렸다고 알린다. 잘린 결과는 올바른 JSON 이 아니다. 요청 자체는 끝난 것이므로 쓰기 요청을 다시 보내지 않는다. 오류 결과도 같은 길이에서 자른다.
- MCP 명령으로 `npm start`·`npm run` 을 쓰지 않는다. npm 이 stdout 에 스크립트 배너를 찍어 MCP 프로토콜(JSON-RPC)을 깨뜨린다. 항상 `node …/mcp/src/index.js` 로 띄운다.

## 개발

```bash
npm run mcp:lint
npm run mcp:test
```

루트의 `npm run lint`·`npm test` 도 이 둘을 함께 돈다. GitHub Actions(`.github/workflows/mcp.yml`)는 `main` 대상 PR·푸시에서 같은 lint·테스트를 Node 20(`engines` 의 가장 낮은 버전)과 최신 LTS 에서 돌린다.

| 파일 | 역할 |
|------|------|
| `src/planka-client.js` | REST 클라이언트(헤더, 쿼리, 오류, 경로 검증) |
| `src/endpoints.js` | 엔드포인트 목록과 검색 |
| `src/tools.js` | 도구 7개 등록 |
| `src/index.js` | 환경변수 검증, stdio 연결 |
| `eslint.config.js` | lint 설정(ESLint 권장 규칙 + Node 전역) |
