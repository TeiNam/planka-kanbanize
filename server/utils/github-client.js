/**
 * GitHub REST API 최소 클라이언트. fetch 를 주입받아 sails 없이 테스트한다.
 * 토큰은 Authorization 헤더에만 쓰고 오류 메시지·로그에는 넣지 않는다.
 */

const { ProxyAgent, fetch: undiciFetch } = require('undici');

const GITHUB_API_BASE_URL = 'https://api.github.com';
const GITHUB_API_VERSION = '2026-03-10';
const REQUEST_TIMEOUT_MS = 15000;
const PER_PAGE = 100;
// 한 번에 받는 이슈 목록 페이지 수 상한(오래 끊겼다가 붙어도 주기 하나가 끝없이 길어지지 않게)
const MAX_PAGES = 10;
const SECOND_MS = 1000;
// 한 초 안에 한 페이지보다 많이 바뀐 구간은 Link 로만 넘어간다. 그 페이지는 MAX_PAGES 에 세지 않고(세면 한 초에
// 1,000건 넘게 바뀐 구간에서 매 주기 같은 앞부분만 읽는다) 이 상한으로만 막는다.
// shortcut: 한 초에 10,000건 넘게 바뀌면 그 구간을 넘지 못한다. 그만큼 바쁜 저장소면 웹훅으로.
const MAX_SAME_SECOND_PAGES = 100;
const NEXT_LINK_REGEX = /<([^>]+)>;\s*rel="next"/;
// 2차 한도는 남은 횟수가 있어도 403·429 와 본문 메시지로만 알려 줄 때가 있다
const SECONDARY_RATE_LIMIT_REGEX = /secondary rate limit/i;
const ISSUE_STATES = ['open', 'closed'];

class GithubApiError extends Error {
  constructor({ method, path, status, isRateLimited }) {
    super(`GitHub API ${method} ${path} failed: ${status}`);

    this.name = 'GithubApiError';
    this.method = method;
    this.path = path;
    this.status = status;
    this.isRateLimited = isRateLimited;
  }
}

const isRateLimitResponse = (response, message) =>
  response.status === 429 ||
  (response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' ||
      response.headers.has('retry-after') ||
      SECONDARY_RATE_LIMIT_REGEX.test(message)));

const readErrorMessage = async (response) => {
  try {
    const body = await response.json();
    return body && typeof body.message === 'string' ? body.message : '';
  } catch (error) {
    return '';
  }
};

// 응답은 외부 데이터다. 번호·상태가 없는 이슈를 쓰면 링크가 깨지거나 카드가 엉뚱하게 옮겨진다
const isValidIssue = (issue) =>
  !!issue && Number.isInteger(issue.number) && ISSUE_STATES.includes(issue.state);

// fetch 오류 메시지·cause 에는 헤더 값(토큰)이 담길 수 있어 원인 코드만 남긴다.
// 연결 문제는 주기 작업이 남은 카드마다 타임아웃을 쌓지 않고 이번 주기를 접는 신호다(isNetworkError).
const createNetworkError = (method, pathname, error, suffix = '') =>
  Object.assign(
    new Error(
      `GitHub API ${method} ${pathname} failed: ${(error.cause && error.cause.code) || error.name}${suffix}`,
    ),
    { isNetworkError: true },
  );

// 요청마다 지금 토큰을 묻는 클라이언트에서 관리자가 토큰을 지웠다는 신호. 보내지 않고 던진다. 건너뛰는 GitHub 오류가
// 아니므로 주기 작업은 이번 주기를 접고(조회 시각을 넘기지 않는다) 카드 훅은 실패로 남기지 않고 그친다.
const createTokenRemovedError = (method, pathname) =>
  Object.assign(new Error(`GitHub API ${method} ${pathname}: token removed, not sent`), {
    isTokenRemoved: true,
  });

// 헤더 뒤 본문을 받다 멈추거나(타임아웃) 끊겨도 연결 문제로 다룬다
const readJson = async (response, method, pathname) => {
  try {
    return await response.json();
  } catch (error) {
    throw createNetworkError(method, pathname, error, ' while reading the response');
  }
};

const toRepositoryPath = (fullName) => fullName.split('/').map(encodeURIComponent).join('/');

// 다음 페이지 주소(Link 헤더의 rel="next"). 없으면 마지막 페이지다.
const getNextLink = (response) => {
  const match = NEXT_LINK_REGEX.exec(response.headers.get('link') || '');
  return match ? match[1] : null;
};

// 토큰이 다른 호스트로 새지 않게 api.github.com 주소만 따라간다
const isGithubApiUrl = (url) => url.startsWith(`${GITHUB_API_BASE_URL}/`);

// getToken 을 주면 요청마다 불러 지금 토큰으로 보낸다(주기 작업·카드 훅: 관리자가 그사이 바꾸면 새 토큰, 지우면 보내지 않는다)
const createGithubClient = ({ token, getToken = async () => token, proxyUrl, fetchImpl }) => {
  const dispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : undefined;
  // 패키지 undici 의 ProxyAgent 는 같은 패키지 fetch 와만 맞는다(내장 fetch 에 넘기면 응답 헤더·content-encoding 을
  // 잃는다). 프록시가 없으면 내장 fetch 를 부를 때 찾는다(테스트가 global.fetch 를 바꿔 끼운다).
  const sendRequest = fetchImpl || (dispatcher ? undiciFetch : (...args) => fetch(...args));

  const send = async (method, url, body) => {
    const { pathname } = new URL(url);
    const currentToken = await getToken();

    if (!currentToken) {
      throw createTokenRemovedError(method, pathname);
    }

    let response;

    try {
      response = await sendRequest(url, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${currentToken}`,
          'User-Agent': 'planka-github-sync',
          'X-GitHub-Api-Version': GITHUB_API_VERSION,
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        dispatcher,
      });
    } catch (error) {
      throw createNetworkError(method, pathname, error);
    }

    if (!response.ok) {
      throw new GithubApiError({
        method,
        path: pathname,
        status: response.status,
        isRateLimited: isRateLimitResponse(response, await readErrorMessage(response)),
      });
    }

    return response;
  };

  const request = async (method, path, body) => {
    const response = await send(method, `${GITHUB_API_BASE_URL}${path}`, body);
    return readJson(response, method, path);
  };

  const requestIssue = async (method, path, body) => {
    const issue = await request(method, path, body);

    if (!isValidIssue(issue)) {
      throw new GithubApiError({ method, path, status: 'invalid-response', isRateLimited: false });
    }

    return issue;
  };

  // 갱신 시각 순으로 받는다. offset 으로 넘기면 그사이 바뀐 이슈가 뒤로 가면서 남은 이슈가 앞 페이지로
  // 밀려 빠지므로, 받은 마지막 시각부터 다시 묻는다(같은 초가 겹치게 1초 앞에서, 중복은 번호로 지운다).
  // 상한까지 받고도 남았으면 resumeSince(다음에 이어 받을 시각)를 돌려준다.
  const listIssuesSince = async (fullName, sinceIso, { maxPages = MAX_PAGES } = {}) => {
    const listPath = `/repos/${toRepositoryPath(fullName)}/issues`;
    const buildUrl = (since) => {
      const query = new URLSearchParams({
        state: 'all',
        since,
        per_page: String(PER_PAGE),
        sort: 'updated',
        direction: 'asc',
      });

      return `${GITHUB_API_BASE_URL}${listPath}?${query}`;
    };

    let since = sinceIso;
    let url = buildUrl(since);
    let issueByNumber = {};
    let pageCount = 0;
    let sameSecondPageCount = 0;

    for (;;) {
      // 다음 요청은 앞 응답을 봐야 정할 수 있어 차례로 받는다
      // eslint-disable-next-line no-await-in-loop
      const response = await send('GET', url);
      // eslint-disable-next-line no-await-in-loop
      const page = await readJson(response, 'GET', listPath);
      // 이슈 목록 API 는 PR 도 섞어 돌려준다
      const issues = page.filter((issue) => !issue.pull_request);

      // 번호·상태가 없는 이슈를 버리면 그 변경을 놓친 채 조회 시각이 넘어간다. 멈추고 다음 주기에 다시 받는다.
      if (!issues.every(isValidIssue)) {
        throw new GithubApiError({
          method: 'GET',
          path: listPath,
          status: 'invalid-response',
          isRateLimited: false,
        });
      }

      // 같은 이슈는 뒤에 받은(더 새) 것을 쓴다
      issueByNumber = {
        ...issueByNumber,
        ...Object.fromEntries(issues.map((issue) => [issue.number, issue])),
      };

      const nextLink = getNextLink(response);

      // 다음 페이지가 없으면 다 받았다(마지막 페이지가 딱 100건이어도)
      if (page.length < PER_PAGE || !nextLink) {
        return { issues: Object.values(issueByNumber), resumeSince: null };
      }

      const nextSince = Date.parse(page[page.length - 1].updated_at) - SECOND_MS;

      if (nextSince > Date.parse(since)) {
        pageCount += 1;
        sameSecondPageCount = 0;
        since = new Date(nextSince).toISOString();
        url = buildUrl(since);

        if (pageCount >= maxPages) {
          break;
        }
      } else {
        // 한 초 안에 한 페이지보다 많이 바뀌었으면 시각으로는 넘어갈 수 없어 Link 로 잇는다.
        // shortcut: Link 는 offset 이라 그사이 그 초의 이슈가 또 바뀌면 하나를 건너뛸 수 있다(REST 목록에 안정된
        // 커서가 없다). 그 초가 다음 주기의 겹침(5분) 안이면 다시 받는다. 그래도 놓치면 안 되는 저장소면 웹훅으로.
        sameSecondPageCount += 1;
        url = nextLink;

        if (!isGithubApiUrl(url) || sameSecondPageCount >= MAX_SAME_SECOND_PAGES) {
          break;
        }
      }
    }

    return { issues: Object.values(issueByNumber), resumeSince: since };
  };

  return {
    // 토큰이 통하는지 본다(호출 한도를 쓰지 않는 엔드포인트). 거절되면 401.
    checkToken: () => request('GET', '/rate_limit'),
    getRepository: (fullName) => request('GET', `/repos/${toRepositoryPath(fullName)}`),
    getIssue: (fullName, number) =>
      requestIssue('GET', `/repos/${toRepositoryPath(fullName)}/issues/${Number(number)}`),
    createIssue: (fullName, { title, body }) =>
      requestIssue('POST', `/repos/${toRepositoryPath(fullName)}/issues`, { title, body }),
    updateIssue: (fullName, number, fields) =>
      requestIssue(
        'PATCH',
        `/repos/${toRepositoryPath(fullName)}/issues/${Number(number)}`,
        fields,
      ),
    listIssuesSince,
  };
};

module.exports = {
  GITHUB_API_BASE_URL,
  GithubApiError,
  createGithubClient,
  createTokenRemovedError,
};
