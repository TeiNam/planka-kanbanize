# Planka MCP

![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-yellow.svg)
![MCP SDK](https://img.shields.io/badge/MCP%20SDK-1.32-000000.svg)
![License](https://img.shields.io/badge/License-PLANKA%20Community-blue.svg)

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20A%20Coffee-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/teinam)

Claude Code 같은 MCP 클라이언트가 API 키로 Planka 를 조작하게 해 주는 stdio MCP 서버다. 보드 읽기, 카드 만들기·옮기기, 댓글은 전용 도구로 하고, 나머지 REST 엔드포인트 135개는 목록과 범용 호출 도구로 부른다.

## Quick Start

Node 20 이상, 실행 중인 Planka(기본 `http://localhost:1337`), 에이전트용 API 키가 필요하다. 키 발급 방법은 아래 [API 키 발급](#api-키-발급)에 있다.
발급한 키를 셸 변수 `PLANKA_API_KEY` 에 넣은 뒤 레포 루트에서 실행한다.

```bash
npm install --prefix mcp
claude mcp add planka -e PLANKA_URL=http://localhost:1337 -e PLANKA_API_KEY="$PLANKA_API_KEY" -- node "$PWD/mcp/src/index.js"
```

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
| `planka_get_board` | 보드 요약: 연결된 GitHub 저장소, 리스트(종류 포함), 카드(GitHub 이슈 번호·상태), 라벨 | 없음 |
| `planka_create_card` | 리스트 맨 위에 카드를 만든다. GitHub 에 연결된 보드면 이슈 번호를 최대 15초 기다려 함께 돌려준다 | 있음 |
| `planka_update_card` | 이름·설명·마감일을 고치거나 같은 보드의 다른 리스트로 옮긴다. 완료 리스트로 옮기면 연결된 이슈도 닫힌다 | 있음 |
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

이슈가 15초 안에 생기지 않으면 `githubIssue` 는 `null` 이고 `note` 로 나중에 확인하는 방법을 알려 준다.
보드가 연결돼 있지 않거나 서버에 `GITHUB_SYNC_TOKEN` 이 없으면 기다리지 않고 바로 돌려준다.

### 에이전트 작업 흐름 예

1. 코드·로그를 분석해 찾은 개선점을 `planka_create_card` 로 등록하고 이슈 번호 `N` 을 받는다.
2. 작업을 시작하면 `planka_update_card` 로 진행 리스트로 옮기고, `planka_add_comment` 로 경과를 남긴다.
3. PR 본문에 `Closes #N` 을 쓴다. PR 이 기본 브랜치에 머지되면 이슈가 닫히고, 5분 주기 동기화가 카드를 완료 리스트로 옮긴다.

## 환경변수

| 이름 | 기본값 | 설명 |
|------|--------|------|
| `PLANKA_API_KEY` | (필수) | 없으면 안내를 남기고 종료 코드 1 로 끝난다 |
| `PLANKA_URL` | `http://localhost:1337` | Planka 주소. 하위 경로 배포(`https://example.com/planka`)도 된다. 계정 정보·쿼리·조각이 붙은 주소는 거부한다 |

## 보안

- 키는 `X-Api-Key` 헤더로만 보낸다. 도구 결과, 오류 메시지, 로그에는 넣지 않는다. 네트워크 오류는 원인 코드(`ECONNREFUSED` 등)만 옮긴다.
- `claude mcp add -e` 로 넣은 키는 Claude Code 설정 파일에 평문으로 저장된다. 키가 새면 관리 화면에서 다시 만들거나 지운다.
- `planka_request` 의 경로는 `/api/` 로 시작해야 한다. `..`(인코딩된 `%2e%2e` 포함), `//`, `\`, `?`, `#`, 제어문자가 있으면 요청 전에 거부한다. 쿼리는 `query` 객체로 따로 받는다.
- 메서드는 GET·POST·PATCH·PUT·DELETE 만 받고, 요청마다 15초 제한이 있다.

## 제한

- 엔드포인트 목록은 시작할 때 이 레포의 `server/config/routes.js` 와 컨트롤러 `@swagger` 요약을 읽어 만든다. 그래서 `mcp/` 를 레포 밖으로 옮기면 `planka_list_endpoints` 는 오류를 돌려준다. 나머지 도구는 그대로 동작한다.
- 컨트롤러에 `@swagger` 가 없는 엔드포인트 33개(스윔레인, 서비스 클래스, 캘린더 일정 등)는 요약 없이 action 이름만 나온다.
- 본문은 JSON 만 보낸다. 파일 업로드와 실시간 이벤트(웹소켓)는 지원하지 않는다.

## 개발

```bash
npm run mcp:test
```

| 파일 | 역할 |
|------|------|
| `src/planka-client.js` | REST 클라이언트(헤더, 쿼리, 오류, 경로 검증) |
| `src/endpoints.js` | 엔드포인트 목록과 검색 |
| `src/tools.js` | 도구 7개 등록 |
| `src/index.js` | 환경변수 검증, stdio 연결 |
