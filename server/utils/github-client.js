/**
 * GitHub REST API 최소 클라이언트. fetch 를 주입받아 sails 없이 테스트한다.
 * 토큰은 Authorization 헤더에만 쓰고 오류 메시지·로그에는 넣지 않는다.
 */

const { ProxyAgent } = require('undici');

const GITHUB_API_BASE_URL = 'https://api.github.com';
const GITHUB_API_VERSION = '2026-03-10';
const REQUEST_TIMEOUT_MS = 15000;
const PER_PAGE = 100;
const NEXT_LINK_REGEX = /<([^>]+)>;\s*rel="next"/;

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

const isRateLimitResponse = (response) =>
  response.status === 429 ||
  (response.status === 403 &&
    (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')));

const toRepositoryPath = (fullName) => fullName.split('/').map(encodeURIComponent).join('/');

// 토큰이 다른 호스트로 새지 않게 api.github.com 주소만 따라간다
const getNextUrl = (response) => {
  const match = NEXT_LINK_REGEX.exec(response.headers.get('link') || '');
  return match && match[1].startsWith(`${GITHUB_API_BASE_URL}/`) ? match[1] : null;
};

const createGithubClient = ({ token, proxyUrl, fetchImpl = fetch }) => {
  const dispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : undefined;

  const send = async (method, url, body) => {
    const { pathname } = new URL(url);
    let response;

    try {
      response = await fetchImpl(url, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'planka-github-sync',
          'X-GitHub-Api-Version': GITHUB_API_VERSION,
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        dispatcher,
      });
    } catch (error) {
      // fetch 오류 메시지·cause 에는 헤더 값(토큰)이 담길 수 있어 원인 코드만 남긴다
      throw new Error(
        `GitHub API ${method} ${pathname} failed: ${(error.cause && error.cause.code) || error.name}`,
      );
    }

    if (!response.ok) {
      throw new GithubApiError({
        method,
        path: pathname,
        status: response.status,
        isRateLimited: isRateLimitResponse(response),
      });
    }

    return response;
  };

  const request = async (method, path, body) => {
    const response = await send(method, `${GITHUB_API_BASE_URL}${path}`, body);
    return response.json();
  };

  const listIssuesSince = async (fullName, sinceIso) => {
    const query = new URLSearchParams({
      state: 'all',
      since: sinceIso,
      per_page: String(PER_PAGE),
      sort: 'updated',
      direction: 'asc',
    });

    let url = `${GITHUB_API_BASE_URL}/repos/${toRepositoryPath(fullName)}/issues?${query}`;
    let issues = [];

    while (url) {
      // 페이지는 앞 응답의 Link 헤더로만 알 수 있어 차례로 받는다
      // eslint-disable-next-line no-await-in-loop
      const response = await send('GET', url);
      // eslint-disable-next-line no-await-in-loop
      const page = await response.json();

      // 이슈 목록 API 는 PR 도 섞어 돌려준다
      issues = [...issues, ...page.filter((issue) => !issue.pull_request)];
      url = getNextUrl(response);
    }

    return issues;
  };

  return {
    getRepository: (fullName) => request('GET', `/repos/${toRepositoryPath(fullName)}`),
    createIssue: (fullName, { title, body }) =>
      request('POST', `/repos/${toRepositoryPath(fullName)}/issues`, { title, body }),
    updateIssue: (fullName, number, fields) =>
      request('PATCH', `/repos/${toRepositoryPath(fullName)}/issues/${Number(number)}`, fields),
    listIssuesSince,
  };
};

module.exports = {
  GITHUB_API_BASE_URL,
  GithubApiError,
  createGithubClient,
};
