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
  let outsider;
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
    outsider = await createApiKeyUser('wiki-search-outsider');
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

  beforeEach(async () => {
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = () => {};
    embedder.requests.length = 0;
    embedder.setDown(false);
    embedder.setBeforeRespond(null);
    embedder.setRevision('test');
    await sails.helpers.wikiSearch.getModel.with({ shouldRefresh: true });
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

    it('embeds a long page in small batches', async () => {
      const body = Array.from({ length: 10 }, (_, i) => `# 절 ${i}\n내용 ${i}`).join('\n');
      const page = await createPage({ title: '긴 문서', body });

      await waitFor(async () => (await chunksOf(page.id)).length === 10);

      expect(embedder.requests.map(({ texts }) => texts.length)).to.deep.equal([4, 4, 2]);
    });

    it('re-embeds an unchanged page after the embedder model changes', async () => {
      const page = await createPage({ title: '모델 교체', body: '# 하나\n내용' });
      await waitFor(async () => (await chunksOf(page.id)).length === 1);
      embedder.requests.length = 0;

      embedder.setRevision('v2');
      await sails.helpers.wikiSearch.getModel.with({ shouldRefresh: true });

      expect(await sails.helpers.wikiSearch.syncPage.with({ wikiPageId: page.id })).to.equal(true);
      expect((await chunksOf(page.id))[0].model).to.equal('stub@v2');
      expect(embedder.requests).to.have.length(1);
    });

    it('re-embeds every section when an embed answers with a new model', async () => {
      const page = await createPage({ title: '모델 교체 중', body: '# 하나\n가\n# 둘\n나' });
      await waitFor(async () => (await chunksOf(page.id)).length === 2);
      embedder.requests.length = 0;

      // 캐시는 아직 옛 모델을 들고 있다
      embedder.setRevision('v2');
      const response = await patchPage(page.id, { body: '# 하나\n가\n# 둘\n다', baseVersion: 1 });
      expect(response.status).to.equal(200);

      const chunks = await waitFor(async () => {
        const rows = await chunksOf(page.id);
        return rows.every((row) => row.page_version === 2) && rows;
      });

      expect(chunks.map(({ model }) => model)).to.deep.equal(['stub@v2', 'stub@v2']);
      expect(embedder.requests.map(({ texts }) => texts.length)).to.deep.equal([1, 2]);
    });

    it('catches up on pages whose sync was missed while the embedder was down', async () => {
      embedder.setDown(true);
      const page = await createPage({ title: '놓친 문서', body: '# 하나\n내용' });
      await sleep(200);
      expect(await chunksOf(page.id)).to.deep.equal([]);
      embedder.setDown(false);

      const results = [];
      const summary = await sails.helpers.wikiSearch.syncStale.with({
        onResult: (result) => results.push(result),
      });

      expect(await chunksOf(page.id)).to.have.length(1);
      expect(summary).to.include({ model: 'stub@test', failedCount: 0 });
      expect(results).to.deep.include({
        index: results.length - 1,
        wikiPageId: page.id,
        status: 'ok',
      });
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

  describe('search API', () => {
    const search = (who, q, projectId = fixture.project.id) =>
      api('get', who, `/api/projects/${projectId}/wiki-search?q=${encodeURIComponent(q)}`);

    // 만들고 색인이 끝날 때까지 기다린다
    const createIndexedPage = async (body, projectId) => {
      const page = await createPage(body, projectId);
      await waitFor(async () => (await chunksOf(page.id)).length > 0);
      return page;
    };

    let searchFixture;

    before(async () => {
      searchFixture = await createFixture({ user: member.user, token: null });
      await ProjectManager.create({ projectId: searchFixture.project.id, userId: member.user.id });
    });

    it('returns the closest section of each page', async () => {
      const projectId = searchFixture.project.id;
      const deploy = await createIndexedPage(
        { title: '운영', body: '# 배포\n이미지 태그 롤백 절차\n# 회의\n점심 메뉴' },
        projectId,
      );
      await createIndexedPage({ title: '잡담', body: '점심 메뉴 고르기' }, projectId);

      const response = await search(member, '롤백 절차', projectId);

      expect(response.status).to.equal(200);
      expect(response.body.items[0]).to.include({ wikiPageId: deploy.id, heading: '배포' });
      expect(response.body.items[0].snippet).to.equal('이미지 태그 롤백 절차');
      expect(
        response.body.items.filter(({ wikiPageId }) => wikiPageId === deploy.id),
      ).to.have.length(1);
      expect(embedder.requests.at(-1)).to.deep.equal({ kind: 'query', texts: ['롤백 절차'] });
    });

    it('excludes archived pages and pages under an archived ancestor', async () => {
      const projectId = searchFixture.project.id;
      const parent = await createIndexedPage(
        { title: '보관 부모', body: '고유단어알파' },
        projectId,
      );
      const child = await createIndexedPage(
        { title: '보관 자식', body: '고유단어알파', parentId: parent.id },
        projectId,
      );
      const visible = await createIndexedPage(
        { title: '보이는 문서', body: '고유단어알파' },
        projectId,
      );

      expect((await patchPage(parent.id, { isArchived: true })).status).to.equal(200);

      const response = await search(member, '고유단어알파', projectId);
      const ids = response.body.items.map(({ wikiPageId }) => wikiPageId);

      expect(ids).to.include(visible.id);
      expect(ids).to.not.include(parent.id);
      expect(ids).to.not.include(child.id);
    });

    it('keeps a visible page when archived sections are closer', async function testCallback() {
      this.timeout(30000);

      const crowdFixture = await createFixture({ user: member.user, token: null });
      const projectId = crowdFixture.project.id;
      await ProjectManager.create({ projectId, userId: member.user.id });

      // 보관 문서 두 개가 후보 한도(100)보다 많은 128개 조각을 더 가까운 점수로 채운다
      const archivedBody = Array.from(
        { length: 64 },
        (_, i) => `# 절 ${i}\n고유단어감마 고유단어델타`,
      ).join('\n');

      for (const i of [0, 1]) {
        const archived = await createIndexedPage(
          { title: `보관 ${i}`, body: archivedBody },
          projectId,
        );
        expect((await patchPage(archived.id, { isArchived: true })).status).to.equal(200);
      }

      const visible = await createIndexedPage({ title: '보이는', body: '고유단어감마' }, projectId);

      const response = await search(member, '고유단어감마 고유단어델타', projectId);

      expect(response.body.items.map(({ wikiPageId }) => wikiPageId)).to.deep.equal([visible.id]);
    });

    it('returns nothing for a query unrelated to every page', async () => {
      const lonelyFixture = await createFixture({ user: member.user, token: null });
      const projectId = lonelyFixture.project.id;
      await ProjectManager.create({ projectId, userId: member.user.id });
      await createIndexedPage({ title: '잡담', body: '점심 메뉴 고르기' }, projectId);

      const response = await search(member, '롤백 절차 이미지 태그', projectId);

      expect(response.status).to.equal(200);
      expect(response.body.items).to.deep.equal([]);
    });

    it('returns at most 10 pages', async function testCallback() {
      this.timeout(30000);

      const crowdFixture = await createFixture({ user: member.user, token: null });
      await ProjectManager.create({ projectId: crowdFixture.project.id, userId: member.user.id });

      for (const i of Array.from({ length: 12 }, (_, index) => index)) {
        await createIndexedPage({ title: `문서 ${i}`, body: '공통단어' }, crowdFixture.project.id);
      }

      const response = await search(member, '공통단어', crowdFixture.project.id);

      expect(response.status).to.equal(200);
      expect(response.body.items).to.have.length(10);
    });

    it('finds pages of a small project next to a large one', async function testCallback() {
      this.timeout(30000);

      const bigFixture = await createFixture({ user: member.user, token: null });
      const smallFixture = await createFixture({ user: member.user, token: null });
      await ProjectManager.create({ projectId: bigFixture.project.id, userId: member.user.id });
      await ProjectManager.create({ projectId: smallFixture.project.id, userId: member.user.id });

      for (const i of Array.from({ length: 40 }, (_, index) => index)) {
        await createIndexedPage(
          { title: `큰 ${i}`, body: '희귀어베타 희귀어베타' },
          bigFixture.project.id,
        );
      }

      const small = await createIndexedPage(
        { title: '작은', body: '희귀어베타 다른 말' },
        smallFixture.project.id,
      );

      const response = await search(member, '희귀어베타', smallFixture.project.id);

      expect(response.body.items.map(({ wikiPageId }) => wikiPageId)).to.deep.equal([small.id]);
    });

    it('rejects an empty or too long query', async () => {
      expect((await search(member, '   ')).status).to.equal(400);
      expect((await search(member, '가'.repeat(201))).status).to.equal(400);
      expect((await search(member, '가'.repeat(200))).status).to.equal(200);
    });

    it('hides the project from non-members', async () => {
      expect((await search(outsider, '배포')).status).to.equal(404);
    });

    it('answers 503 when the embedder is down', async () => {
      embedder.setDown(true);

      const response = await search(member, '배포');

      expect(response.status).to.equal(503);
      expect(response.body.code).to.equal('E_SERVICE_UNAVAILABLE');
    });

    it('answers 404 when wiki search is not enabled', async () => {
      sails.config.custom.wikiSearchEmbedderUrl = undefined;

      try {
        const response = await search(member, '배포');

        expect(response.status).to.equal(404);
        expect(response.body.message).to.equal('Wiki search is not enabled');
      } finally {
        sails.config.custom.wikiSearchEmbedderUrl = embedder.url;
      }
    });

    it('notices a search table created after it was found missing', async () => {
      await sails.sendNativeQuery('ALTER TABLE wiki_page_chunk RENAME TO wiki_page_chunk_hidden');

      try {
        expect(await sails.helpers.wikiSearch.isEnabled.with({ shouldRefresh: true })).to.equal(
          false,
        );
      } finally {
        await sails.sendNativeQuery('ALTER TABLE wiki_page_chunk_hidden RENAME TO wiki_page_chunk');
      }

      expect(await sails.helpers.wikiSearch.isEnabled()).to.equal(true);
    });

    it('tells the client whether wiki search is enabled', async () => {
      const enabled = await api('get', member, '/api/bootstrap');

      sails.config.custom.wikiSearchEmbedderUrl = undefined;
      const disabled = await api('get', member, '/api/bootstrap');
      sails.config.custom.wikiSearchEmbedderUrl = embedder.url;

      expect(enabled.body.item.isWikiSearchEnabled).to.equal(true);
      expect(disabled.body.item.isWikiSearchEnabled).to.equal(false);
    });
  });
});
