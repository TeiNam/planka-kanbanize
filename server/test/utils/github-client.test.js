const { expect } = require('chai');

const { GithubApiError, createGithubClient } = require('../../utils/github-client');

// 호출을 기록하고 준비된 응답을 차례로 돌려주는 가짜 fetch
const setup = (responses) => {
  const calls = [];
  const queue = [...responses];

  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const { status, body, headers = {} } = queue.shift();

    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(headers),
      json: async () => body,
    };
  };

  return { calls, client: createGithubClient({ token: 'tok', fetchImpl }) };
};

const SECOND_MS = 1000;
const BASE_TIME = Date.parse('2026-12-15T00:00:00Z');
const at = (seconds) => new Date(BASE_TIME + seconds * SECOND_MS).toISOString().replace('.000', '');

// updated_at 오름차순·offset 페이지(Link)를 흉내 내는 가짜 이슈 목록 API. 응답 뒤 onResponse 로 그사이 변경을 넣는다.
const createIssueListServer = (issues, onResponse = () => {}) => {
  const server = { issues, urls: [] };

  const fetchImpl = async (url) => {
    server.urls.push(url);
    const query = new URL(url).searchParams;
    const perPage = Number(query.get('per_page'));
    const page = Number(query.get('page') || '1');
    const matching = server.issues
      .filter((issue) => Date.parse(issue.updated_at) >= Date.parse(query.get('since')))
      .sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at) || a.number - b.number);
    const body = matching.slice((page - 1) * perPage, page * perPage);
    const nextUrl = new URL(url);
    nextUrl.searchParams.set('page', String(page + 1));
    const headers = matching.length > page * perPage ? { link: `<${nextUrl}>; rel="next"` } : {};

    onResponse(server);

    return { status: 200, ok: true, headers: new Headers(headers), json: async () => body };
  };

  return { server, client: createGithubClient({ token: 'tok', fetchImpl }) };
};

const makeIssues = (count, updatedAt = (index) => at(index)) =>
  Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    state: 'open',
    body: '',
    updated_at: updatedAt(index),
  }));

describe('github-client', () => {
  it('createIssue: POST 경로·헤더·본문', async () => {
    const { client, calls } = setup([{ status: 201, body: { number: 7, state: 'open' } }]);

    const issue = await client.createIssue('o/r', { title: 't', body: 'b' });

    expect(issue.number).to.equal(7);
    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r/issues');
    expect(calls[0].init.method).to.equal('POST');
    expect(calls[0].init.headers.Authorization).to.equal('Bearer tok');
    expect(calls[0].init.headers['X-GitHub-Api-Version']).to.equal('2026-03-10');
    expect(JSON.parse(calls[0].init.body)).to.deep.equal({ title: 't', body: 'b' });
  });

  it('updateIssue: PATCH 경로와 본문', async () => {
    const { client, calls } = setup([{ status: 200, body: { number: 3, state: 'closed' } }]);

    await client.updateIssue('o/r', 3, { state: 'closed', state_reason: 'completed' });

    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r/issues/3');
    expect(calls[0].init.method).to.equal('PATCH');
    expect(JSON.parse(calls[0].init.body)).to.deep.equal({
      state: 'closed',
      state_reason: 'completed',
    });
  });

  it('getIssue: GET 경로, 번호·상태가 없는 응답은 invalid-response 오류', async () => {
    const { client, calls } = setup([
      { status: 200, body: { number: 3, state: 'closed' } },
      { status: 200, body: { message: 'x' } },
    ]);

    const issue = await client.getIssue('o/r', 3);
    const error = await client.getIssue('o/r', 3).catch((e) => e);

    expect(issue.state).to.equal('closed');
    expect(calls[0].init.method).to.equal('GET');
    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r/issues/3');
    expect(error).to.be.instanceOf(GithubApiError);
    expect(error.status).to.equal('invalid-response');
  });

  it('getRepository: GET 결과를 돌려준다', async () => {
    const { client, calls } = setup([
      { status: 200, body: { full_name: 'O/R', private: true, has_issues: true } },
    ]);

    const repository = await client.getRepository('o/r');

    expect(repository.full_name).to.equal('O/R');
    expect(calls[0].init.method).to.equal('GET');
    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r');
  });

  it('listIssuesSince: PR 은 빼고, 끝까지 받으면 resumeSince null', async () => {
    const { client, calls } = setup([
      {
        status: 200,
        body: [
          { number: 1, state: 'open', updated_at: at(1) },
          { number: 2, state: 'open', updated_at: at(2), pull_request: {} },
        ],
      },
    ]);

    const result = await client.listIssuesSince('o/r', '2026-12-15T00:00:00.000Z');

    expect(result.issues.map((issue) => issue.number)).to.deep.equal([1]);
    expect(result.resumeSince).to.equal(null);
    expect(calls[0].url).to.include('state=all').and.include('since=2026-12-15T00%3A00%3A00.000Z');
  });

  it('listIssuesSince: 번호나 상태가 없는 이슈가 섞이면 버리지 않고 invalid-response 로 멈춘다', async () => {
    const invalidPages = [
      [{ number: 3, updated_at: at(3) }],
      [{ state: 'closed', updated_at: at(4) }],
    ];

    const errors = await Promise.all(
      invalidPages.map((body) =>
        setup([{ status: 200, body }])
          .client.listIssuesSince('o/r', '2026-12-15T00:00:00.000Z')
          .catch((e) => e),
      ),
    );

    errors.forEach((error) => {
      expect(error).to.be.instanceOf(GithubApiError);
      expect(error.status).to.equal('invalid-response');
      expect(error.isRateLimited).to.equal(false);
    });
  });

  it('응답 본문을 받다 멈추면(타임아웃 등) 네트워크 오류로 알린다', async () => {
    const fetchImpl = async () => ({
      status: 200,
      ok: true,
      headers: new Headers(),
      json: async () => {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      },
    });
    const client = createGithubClient({ token: 'tok', fetchImpl });

    const [repositoryError, listError] = await Promise.all([
      client.getRepository('o/r').catch((e) => e),
      client.listIssuesSince('o/r', '2026-12-15T00:00:00.000Z').catch((e) => e),
    ]);

    expect(repositoryError.message).to.equal(
      'GitHub API GET /repos/o/r failed: TimeoutError while reading the response',
    );
    // 주기 작업이 남은 카드마다 타임아웃을 쌓지 않고 이번 주기를 접는 신호
    expect(repositoryError.isNetworkError).to.equal(true);
    expect(listError.isNetworkError).to.equal(true);
    expect(listError.message).to.not.include('tok');
  });

  it('listIssuesSince: 페이지 사이에 앞 페이지 이슈가 바뀌어도 뒤 이슈를 빠뜨리지 않는다', async () => {
    const { client } = createIssueListServer(makeIssues(150), (server) => {
      // 첫 페이지를 받은 직후 5번 이슈가 닫힌다(갱신 시각이 맨 뒤로 간다)
      if (server.urls.length === 1) {
        // eslint-disable-next-line no-param-reassign
        server.issues = server.issues.map((issue) =>
          issue.number === 5 ? { ...issue, state: 'closed', updated_at: at(1000) } : issue,
        );
      }
    });

    const { issues, resumeSince } = await client.listIssuesSince('o/r', at(0));
    const numbers = issues.map((issue) => issue.number);

    expect(numbers).to.have.lengthOf(150);
    expect(new Set(numbers).size).to.equal(150);
    expect(issues.find((issue) => issue.number === 5).state).to.equal('closed');
    expect(resumeSince).to.equal(null);
  });

  it('listIssuesSince: 한 초에 한 페이지보다 많이 바뀌어도 Link 로 이어 받는다', async () => {
    const { client, server } = createIssueListServer(makeIssues(150, () => at(10)));

    const { issues } = await client.listIssuesSince('o/r', at(0));

    expect(issues).to.have.lengthOf(150);
    expect(server.urls.every((url) => url.startsWith('https://api.github.com/'))).to.equal(true);
  });

  it('listIssuesSince: 페이지 수 상한에서 멈추고 이어 받을 시각을 돌려준다', async () => {
    const { client, server } = createIssueListServer(makeIssues(250));

    const { issues, resumeSince } = await client.listIssuesSince('o/r', at(0), { maxPages: 2 });

    expect(server.urls).to.have.lengthOf(2);
    expect(new Set(issues.map((issue) => issue.number)).size).to.equal(issues.length);
    expect(resumeSince).to.be.a('string');
    // 이어 받는 쪽이 빠뜨리지 않도록 받은 마지막 이슈의 시각보다 늦지 않다
    const lastUpdated = Math.max(...issues.map((issue) => Date.parse(issue.updated_at)));
    expect(Date.parse(resumeSince)).to.be.at.most(lastUpdated);
  });

  it('listIssuesSince: 마지막 페이지가 딱 100건이어도 다음 페이지가 없으면 다 받은 것이다', async () => {
    const { client } = createIssueListServer(makeIssues(100, () => at(10)));

    const { issues, resumeSince } = await client.listIssuesSince('o/r', at(0));

    expect(issues).to.have.lengthOf(100);
    expect(resumeSince).to.equal(null);
  });

  it('listIssuesSince: 한 초에 1,000건 넘게 바뀌어도 페이지 상한에 막히지 않고 끝까지 받는다', async () => {
    const issues = [
      ...makeIssues(1050, () => at(10)),
      ...makeIssues(5, (index) => at(11 + index)).map((issue) => ({
        ...issue,
        number: issue.number + 1050,
      })),
    ];
    const { client } = createIssueListServer(issues);

    const result = await client.listIssuesSince('o/r', at(0));

    expect(result.issues).to.have.lengthOf(1055);
    expect(result.resumeSince).to.equal(null);
  });

  it('createIssue·updateIssue: 번호·상태가 없는 응답은 invalid-response 오류', async () => {
    const { client } = setup([
      { status: 201, body: { message: 'unexpected payload' } },
      { status: 200, body: { number: 3 } },
    ]);

    const created = await client.createIssue('o/r', { title: 't', body: 'b' }).catch((e) => e);
    const updated = await client.updateIssue('o/r', 3, { title: 't' }).catch((e) => e);

    expect(created).to.be.instanceOf(GithubApiError);
    expect(created.status).to.equal('invalid-response');
    expect(created.isRateLimited).to.equal(false);
    expect(updated).to.be.instanceOf(GithubApiError);
    expect(updated.status).to.equal('invalid-response');
  });

  it('403 + 본문 secondary rate limit 메시지 → isRateLimited (남은 횟수·Retry-After 없음)', async () => {
    const { client } = setup([
      {
        status: 403,
        body: { message: 'You have exceeded a secondary rate limit. Please wait a few minutes.' },
        headers: { 'x-ratelimit-remaining': '4999' },
      },
      { status: 403, body: { message: 'Resource not accessible by personal access token' } },
    ]);

    const limited = await client.updateIssue('o/r', 1, { state: 'open' }).catch((e) => e);
    const forbidden = await client.updateIssue('o/r', 1, { state: 'open' }).catch((e) => e);

    expect(limited.isRateLimited).to.equal(true);
    expect(forbidden.isRateLimited).to.equal(false);
  });

  it('다음 페이지 주소가 api.github.com이 아니면 따라가지 않고 다 받지 못한 것으로 알린다', async () => {
    const { client, calls } = setup([
      {
        status: 200,
        // 한 초 안에 한 페이지가 꽉 차 Link 로만 이어 받을 수 있다
        body: makeIssues(100, () => at(0)),
        headers: { link: '<https://evil.example/x>; rel="next"' },
      },
    ]);

    const { resumeSince } = await client.listIssuesSince('o/r', at(0));

    expect(calls).to.have.lengthOf(1);
    expect(resumeSince).to.be.a('string');
  });

  it('403 + x-ratelimit-remaining: 0 → isRateLimited', async () => {
    const { client } = setup([
      { status: 403, body: {}, headers: { 'x-ratelimit-remaining': '0' } },
    ]);

    const error = await client.updateIssue('o/r', 1, { state: 'open' }).catch((e) => e);

    expect(error).to.be.instanceOf(GithubApiError);
    expect(error.isRateLimited).to.equal(true);
  });

  it('429 → isRateLimited, 404 → 아님, 메시지에 토큰 없음', async () => {
    const { client } = setup([
      { status: 429, body: {} },
      { status: 404, body: { message: 'Not Found' } },
    ]);

    const limited = await client.getRepository('o/r').catch((e) => e);
    expect(limited.isRateLimited).to.equal(true);

    const notFound = await client.getRepository('o/r').catch((e) => e);
    expect(notFound.status).to.equal(404);
    expect(notFound.isRateLimited).to.equal(false);
    expect(notFound.message).to.not.include('tok');
  });

  it('fetch 가 헤더 값을 거절해도 오류 메시지에 토큰이 없다', async () => {
    // 실제 fetch: 줄바꿈이 섞인 값은 네트워크 전에 거절되고, 기본 메시지에는 헤더 값이 통째로 들어간다
    const client = createGithubClient({ token: 'tok-SECRET\nsecond-line' });

    const error = await client.getRepository('o/r').catch((e) => e);

    expect(error).to.be.an('error');
    expect(error.message).to.not.include('SECRET');
  });

  it('네트워크 실패는 메서드·경로와 원인 코드만 남긴다', async () => {
    const fetchImpl = async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    };
    const client = createGithubClient({ token: 'tok', fetchImpl });

    const error = await client.getRepository('o/r').catch((e) => e);

    expect(error.message).to.equal('GitHub API GET /repos/o/r failed: ECONNREFUSED');
    // 네트워크 장애는 이번 주기를 멈추는 신호다(카드마다 타임아웃이 쌓이지 않게)
    expect(error.isNetworkError).to.equal(true);
  });

  it('getToken 을 주면 요청마다 지금 토큰으로 보낸다(그사이 관리자가 바꾼 토큰을 쓴다)', async () => {
    const authorizations = [];
    const tokens = ['first-token', 'second-token'];
    const fetchImpl = async (url, init) => {
      authorizations.push(init.headers.Authorization);
      return { status: 200, ok: true, headers: new Headers(), json: async () => ({ id: 1 }) };
    };
    const client = createGithubClient({ getToken: async () => tokens.shift(), fetchImpl });

    await client.getRepository('o/r');
    await client.getRepository('o/r');

    expect(authorizations).to.deep.equal(['Bearer first-token', 'Bearer second-token']);
  });

  it('getToken 이 토큰을 주지 않으면(관리자가 지움) 보내지 않고, 건너뛰는 GitHub 오류가 아닌 isTokenRemoved 로 알린다', async () => {
    let fetchCount = 0;
    const fetchImpl = async () => {
      fetchCount += 1;
      return { status: 201, ok: true, headers: new Headers(), json: async () => ({}) };
    };
    const client = createGithubClient({ getToken: async () => null, fetchImpl });

    const error = await client.createIssue('o/r', { title: 't', body: 'b' }).catch((e) => e);

    expect(error.isTokenRemoved).to.equal(true);
    expect(error).to.not.be.an.instanceOf(GithubApiError);
    expect(error.message).to.equal('GitHub API POST /repos/o/r/issues: token removed, not sent');
    expect(fetchCount).to.equal(0);
  });

  it('프록시를 쓰면 내장 fetch 가 아닌 undici fetch 로 보내고, 프록시가 없으면 내장 fetch 로 보낸다', async () => {
    const savedFetch = global.fetch;
    let globalCalls = 0;
    global.fetch = async () => {
      globalCalls += 1;
      return new Response('{}', { status: 200 });
    };

    try {
      // 닫힌 포트라 undici 로 보내면 연결 실패, 내장 fetch 로 갔다면 가짜 응답(200)이 온다
      const proxied = createGithubClient({ token: 'tok', proxyUrl: 'http://127.0.0.1:9' });
      const error = await proxied.checkToken().catch((caught) => caught);
      expect(error.isNetworkError).to.equal(true);
      expect(globalCalls).to.equal(0);

      await createGithubClient({ token: 'tok' }).checkToken();
      expect(globalCalls).to.equal(1);
    } finally {
      global.fetch = savedFetch;
    }
  });
});
