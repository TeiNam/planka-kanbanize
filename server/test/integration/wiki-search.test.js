/**
 * 위키 의미 검색(색인 동기화·검색 API) 통합 테스트. vchord 가 있는 Postgres 테스트 DB 에서만 돈다.
 */

const request = require('supertest');
const { expect } = require('chai');

const { createApiKeyUser, createFixture, skipUnlessPostgres } = require('../fixtures/github-sync');
const { startStubEmbedder } = require('../fixtures/wiki-search-embedder');

const WAIT_TIMEOUT_MS = 3000;

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// 비동기 색인이 끝날 때까지 기다린다
const waitFor = async (check) => {
  const startedAt = Date.now();

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const result = await check();

    if (result) {
      return result;
    }

    if (Date.now() - startedAt > WAIT_TIMEOUT_MS) {
      throw new Error('timed out waiting for wiki search sync');
    }

    await sleep(50);
  }
};

const chunksOf = async (wikiPageId) => {
  const { rows } = await sails.sendNativeQuery(
    'SELECT chunk_index, heading, content, page_version, model FROM wiki_page_chunk ' +
      'WHERE wiki_page_id = $1 ORDER BY chunk_index',
    [wikiPageId],
  );

  return rows;
};

describe('wiki semantic search', () => {
  let embedder;
  let fixture;
  let member;
  let savedUrl;
  let savedBroadcast;

  before(skipUnlessPostgres);

  before(async function beforeCallback() {
    const { rows } = await sails.sendNativeQuery(
      "SELECT to_regclass('wiki_page_chunk') IS NOT NULL AS exists",
    );

    if (!rows[0].exists) {
      this.skip();
    }

    embedder = await startStubEmbedder();
    savedUrl = sails.config.custom.wikiSearchEmbedderUrl;
    sails.config.custom.wikiSearchEmbedderUrl = embedder.url;
    await sails.helpers.wikiSearch.isEnabled.with({ shouldRefresh: true });

    member = await createApiKeyUser('wiki-search-member');
    fixture = await createFixture({ user: member.user, token: null });
    await ProjectManager.create({ projectId: fixture.project.id, userId: member.user.id });
  });

  after(async () => {
    if (embedder) {
      sails.config.custom.wikiSearchEmbedderUrl = savedUrl;
      await sails.helpers.wikiSearch.isEnabled.with({ shouldRefresh: true });
      await embedder.close();
    }
  });

  beforeEach(() => {
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = () => {};
    embedder.requests.length = 0;
    embedder.setDown(false);
    embedder.setBeforeRespond(null);
  });

  afterEach(() => {
    sails.sockets.broadcast = savedBroadcast;
  });

  const api = (method, { apiKey }, path, body) => {
    const req = request(sails.hooks.http.app)[method](path).set('X-Api-Key', apiKey);
    return body === undefined ? req : req.send(body);
  };

  const createPage = async (body, projectId = fixture.project.id) => {
    const response = await api('post', member, `/api/projects/${projectId}/wiki-pages`, body);
    expect(response.status).to.equal(200);
    return response.body.item;
  };

  const patchPage = (id, body) => api('patch', member, `/api/wiki-pages/${id}`, body);

  describe('sync', () => {
    it('indexes a page after it is created', async () => {
      const page = await createPage({
        title: '배포 가이드',
        body: '# 준비\n서버 점검\n# 실행\n명령',
      });

      const chunks = await waitFor(async () => {
        const rows = await chunksOf(page.id);
        return rows.length === 2 && rows;
      });

      expect(chunks.map(({ heading }) => heading)).to.deep.equal(['준비', '실행']);
      expect(chunks[0]).to.include({ page_version: 1, model: 'stub@test' });
      expect(embedder.requests[0]).to.deep.equal({
        kind: 'document',
        texts: ['배포 가이드 › 준비\n\n서버 점검', '배포 가이드 › 실행\n\n명령'],
      });
    });

    it('embeds only the sections that changed', async () => {
      const page = await createPage({ title: '회의록', body: '# 안건\n예산\n# 결정\n보류' });
      await waitFor(async () => (await chunksOf(page.id)).length === 2);
      embedder.requests.length = 0;

      const response = await patchPage(page.id, {
        body: '# 안건\n예산\n# 결정\n승인',
        baseVersion: 1,
      });
      expect(response.status).to.equal(200);

      const chunks = await waitFor(async () => {
        const rows = await chunksOf(page.id);
        return rows.every((row) => row.page_version === 2) && rows;
      });

      expect(chunks.map(({ content }) => content)).to.deep.equal(['예산', '승인']);
      expect(embedder.requests).to.deep.equal([
        { kind: 'document', texts: ['회의록 › 결정\n\n승인'] },
      ]);
    });

    it('does not write chunks when the page moved on while embedding', async () => {
      const page = await createPage({ title: '경쟁', body: '첫 내용' });
      await waitFor(async () => (await chunksOf(page.id)).length === 1);

      // 임베딩하는 사이 다른 저장이 판을 올린다
      embedder.setBeforeRespond(async () => {
        embedder.setBeforeRespond(null);
        await WikiPage.qm.updateOne({ id: page.id }, { version: 3 });
      });

      await WikiPage.qm.updateOne({ id: page.id }, { body: '둘째 내용', version: 2 });
      const isWritten = await sails.helpers.wikiSearch.syncPage.with({ wikiPageId: page.id });

      expect(isWritten).to.equal(false);
      expect((await chunksOf(page.id)).map(({ content }) => content)).to.deep.equal(['첫 내용']);
    });

    it('still saves the page when the embedder is down', async () => {
      embedder.setDown(true);

      const page = await createPage({ title: '임베더 다운', body: '내용' });
      const response = await patchPage(page.id, { body: '고친 내용', baseVersion: 1 });

      expect(response.status).to.equal(200);
      expect(response.body.item.version).to.equal(2);

      await sleep(200);
      expect(await chunksOf(page.id)).to.deep.equal([]);

      embedder.setDown(false);
      expect(await sails.helpers.wikiSearch.syncPage.with({ wikiPageId: page.id })).to.equal(true);
      expect((await chunksOf(page.id)).map(({ content }) => content)).to.deep.equal(['고친 내용']);
    });

    it('treats a malformed embedder response as unavailable', async () => {
      // 벡터 차원이 128 이 아닌 응답
      embedder.setBeforeRespond(async () => ({
        model: 'stub',
        revision: 'test',
        embeddings: [[[1, 2]]],
      }));

      const result = await sails.helpers.wikiSearch.embed
        .with({ kind: 'query', texts: ['질의'] })
        .tolerate('embedderUnavailable', () => 'unavailable');

      expect(result).to.equal('unavailable');
    });
  });
});
