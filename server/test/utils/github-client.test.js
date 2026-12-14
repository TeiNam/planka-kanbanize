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

describe('github-client', () => {
  it('createIssue: POST 경로·헤더·본문', async () => {
    const { client, calls } = setup([{ status: 201, body: { number: 7 } }]);

    const issue = await client.createIssue('o/r', { title: 't', body: 'b' });

    expect(issue.number).to.equal(7);
    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r/issues');
    expect(calls[0].init.method).to.equal('POST');
    expect(calls[0].init.headers.Authorization).to.equal('Bearer tok');
    expect(calls[0].init.headers['X-GitHub-Api-Version']).to.equal('2026-03-10');
    expect(JSON.parse(calls[0].init.body)).to.deep.equal({ title: 't', body: 'b' });
  });

  it('updateIssue: PATCH 경로와 본문', async () => {
    const { client, calls } = setup([{ status: 200, body: { number: 3 } }]);

    await client.updateIssue('o/r', 3, { state: 'closed', state_reason: 'completed' });

    expect(calls[0].url).to.equal('https://api.github.com/repos/o/r/issues/3');
    expect(calls[0].init.method).to.equal('PATCH');
    expect(JSON.parse(calls[0].init.body)).to.deep.equal({
      state: 'closed',
      state_reason: 'completed',
    });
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

  it('listIssuesSince: 페이지를 끝까지 따라가고 PR을 뺀다', async () => {
    const { client, calls } = setup([
      {
        status: 200,
        body: [{ number: 1 }, { number: 2, pull_request: {} }],
        headers: { link: '<https://api.github.com/repositories/9/issues?page=2>; rel="next"' },
      },
      { status: 200, body: [{ number: 3 }] },
    ]);

    const issues = await client.listIssuesSince('o/r', '2026-12-15T00:00:00.000Z');

    expect(issues.map((issue) => issue.number)).to.deep.equal([1, 3]);
    expect(calls[0].url).to.include('state=all').and.include('since=2026-12-15T00%3A00%3A00.000Z');
    expect(calls[1].url).to.equal('https://api.github.com/repositories/9/issues?page=2');
  });

  it('다음 페이지 주소가 api.github.com이 아니면 따라가지 않는다', async () => {
    const { client, calls } = setup([
      {
        status: 200,
        body: [{ number: 1 }],
        headers: { link: '<https://evil.example/x>; rel="next"' },
      },
    ]);

    await client.listIssuesSince('o/r', '2026-12-15T00:00:00.000Z');

    expect(calls).to.have.lengthOf(1);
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
  });
});
