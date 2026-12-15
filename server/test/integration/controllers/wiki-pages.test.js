/**
 * 위키 문서 API(목록·조회·만들기·고치기·삭제·수정 기록) 통합 테스트. Postgres 테스트 DB 에서만 돈다.
 */

const request = require('supertest');
const { expect } = require('chai');

const {
  createApiKeyUser,
  createFixture,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

describe('controllers/wiki-pages', () => {
  let fixture;
  let manager;
  let author;
  let other;
  let viewer;
  let outsider;
  let admin;
  let otherFixture;
  let savedBroadcast;
  let broadcasts;

  before(skipUnlessPostgres);

  const addMember = (user, role) =>
    BoardMembership.create({
      projectId: fixture.project.id,
      boardId: fixture.board.id,
      userId: user.user.id,
      role,
    }).fetch();

  before(async () => {
    manager = await createApiKeyUser('wiki-manager');
    author = await createApiKeyUser('wiki-author');
    other = await createApiKeyUser('wiki-other');
    viewer = await createApiKeyUser('wiki-viewer');
    outsider = await createApiKeyUser('wiki-outsider');
    admin = await createApiKeyUser('wiki-admin', User.Roles.ADMIN);
    fixture = await createFixture({ user: manager.user, token: null });
    otherFixture = await createFixture({ user: manager.user, token: null });

    await ProjectManager.create({ projectId: fixture.project.id, userId: manager.user.id });
    await addMember(author, BoardMembership.Roles.EDITOR);
    await addMember(other, BoardMembership.Roles.EDITOR);
    await addMember(viewer, BoardMembership.Roles.VIEWER);
  });

  beforeEach(() => {
    broadcasts = [];
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => {
      broadcasts.push({ room, event, data });
    };
  });

  afterEach(() => {
    sails.sockets.broadcast = savedBroadcast;
  });

  const api = (method, { apiKey }, path, body) => {
    const req = request(sails.hooks.http.app)[method](path).set('X-Api-Key', apiKey);
    return body === undefined ? req : req.send(body);
  };

  const create = (who, body = {}, projectId = fixture.project.id) =>
    api('post', who, `/api/projects/${projectId}/wiki-pages`, { title: '문서', ...body });

  const patch = (who, id, body) => api('patch', who, `/api/wiki-pages/${id}`, body);

  const revisionsOf = (pageId) => WikiPageRevision.qm.getByWikiPageId(pageId);

  // 작성자가 만든 문서의 id
  const createdBy = async (who, body) => {
    const response = await create(who, body);
    expect(response.status).to.equal(200);
    return response.body.item.id;
  };

  it('member can create markdown page and list omits body', async () => {
    const response = await create(author, { title: '  첫 문서  ', body: '# 안녕' });

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({
      title: '첫 문서',
      body: '# 안녕',
      version: 1,
      type: 'markdown',
      othersPermission: 'edit',
      creatorUserId: author.user.id,
    });

    const list = await api('get', other, `/api/projects/${fixture.project.id}/wiki-pages`);
    const listed = list.body.items.find(({ id }) => id === response.body.item.id);

    expect(list.status).to.equal(200);
    expect(listed).to.include({ title: '첫 문서', version: 1 });
    expect(listed).to.not.have.property('body');
    expect(await revisionsOf(response.body.item.id)).to.have.length(1);

    const shown = await api('get', other, `/api/wiki-pages/${response.body.item.id}`);

    expect(shown.body.item.body).to.equal('# 안녕');
    expect(shown.body.included).to.include.keys('attachments', 'cardLinks', 'cards', 'users');
    expect(shown.body.included.users.map(({ id }) => id)).to.include(author.user.id);
  });

  it('new pages go to the end among siblings', async () => {
    const a = (await create(author, { title: 'a' })).body.item;
    const b = (await create(author, { title: 'b' })).body.item;

    expect(b.position).to.be.greaterThan(a.position);
  });

  it('viewer board member can edit an edit-permission page', async () => {
    const id = await createdBy(author);
    const response = await patch(viewer, id, { title: '보기 전용 멤버가 고침', baseVersion: 1 });

    expect(response.status).to.equal(200);
    expect(response.body.item.title).to.equal('보기 전용 멤버가 고침');
  });

  it('others cannot edit a read-permission page but author and manager can', async () => {
    const id = await createdBy(author, { title: '잠김' });
    await patch(author, id, { othersPermission: 'read' });

    expect((await patch(other, id, { title: 'x', baseVersion: 1 })).status).to.equal(403);
    expect((await patch(author, id, { title: 'y', baseVersion: 1 })).status).to.equal(200);
    expect((await patch(manager, id, { title: 'z', baseVersion: 2 })).status).to.equal(200);
    expect((await patch(admin, id, { title: 'w', baseVersion: 3 })).status).to.equal(200);
  });

  it('only author and manager can delete', async () => {
    const id = await createdBy(author);

    expect((await api('delete', other, `/api/wiki-pages/${id}`)).status).to.equal(403);
    expect((await api('delete', viewer, `/api/wiki-pages/${id}`)).status).to.equal(403);
    expect((await api('delete', author, `/api/wiki-pages/${id}`)).status).to.equal(200);
    expect(await WikiPage.qm.getOneById(id)).to.equal(null);

    const id2 = await createdBy(author);

    expect((await api('delete', manager, `/api/wiki-pages/${id2}`)).status).to.equal(200);
  });

  it('only author and manager can change othersPermission', async () => {
    const id = await createdBy(author);

    expect((await patch(other, id, { othersPermission: 'read' })).status).to.equal(403);
    expect((await patch(manager, id, { othersPermission: 'read' })).status).to.equal(200);
    expect((await patch(author, id, { othersPermission: 'edit' })).status).to.equal(200);
  });

  it('non member gets 404 everywhere', async () => {
    const id = await createdBy(author);
    const revisionId = (await revisionsOf(id))[0].id;
    const statuses = await Promise.all([
      api('get', outsider, `/api/projects/${fixture.project.id}/wiki-pages`),
      api('get', outsider, `/api/wiki-pages/${id}`),
      create(outsider),
      patch(outsider, id, { title: 'x', baseVersion: 1 }),
      api('delete', outsider, `/api/wiki-pages/${id}`),
      api('get', outsider, `/api/wiki-pages/${id}/revisions`),
      api('get', outsider, `/api/wiki-page-revisions/${revisionId}`),
      api('post', outsider, `/api/wiki-page-revisions/${revisionId}/restore`, { baseVersion: 1 }),
    ]);

    expect(statuses.map(({ status }) => status)).to.deep.equal(Array(8).fill(404));
    expect((await WikiPage.qm.getOneById(id)).title).to.equal('문서');
  });

  it('former author loses access', async () => {
    const former = await createApiKeyUser('wiki-former');
    const membership = await addMember(former, BoardMembership.Roles.EDITOR);
    const id = await createdBy(former);

    expect((await api('get', former, `/api/wiki-pages/${id}`)).status).to.equal(200);

    await BoardMembership.destroy({ id: membership.id });

    expect((await api('get', former, `/api/wiki-pages/${id}`)).status).to.equal(404);
    expect((await api('get', manager, `/api/wiki-pages/${id}`)).status).to.equal(200);
  });

  it('stale baseVersion returns 409 and keeps content', async () => {
    const id = await createdBy(author, { title: '원본', body: 'v1' });
    await patch(author, id, { body: 'v2', baseVersion: 1 });

    const response = await patch(other, id, { body: '덮어쓰기', baseVersion: 1 });
    const page = await WikiPage.qm.getOneById(id);

    expect(response.status).to.equal(409);
    expect(response.body.message).to.equal('Wiki page changed');
    expect(page).to.include({ body: 'v2', version: 2 });
    expect(await revisionsOf(id)).to.have.length(2);
  });

  it('concurrent saves with same baseVersion', async () => {
    const id = await createdBy(author, { body: 'v1' });
    const responses = await Promise.all([
      patch(author, id, { body: 'A', baseVersion: 1 }),
      patch(other, id, { body: 'B', baseVersion: 1 }),
    ]);

    expect(responses.map(({ status }) => status).sort()).to.deep.equal([200, 409]);
    expect(await revisionsOf(id)).to.have.length(2);
    expect((await WikiPage.qm.getOneById(id)).version).to.equal(2);
  });

  it('title or body without baseVersion returns 400', async () => {
    const id = await createdBy(author);

    expect((await patch(author, id, { title: 'x' })).status).to.equal(400);
    expect((await patch(author, id, { body: 'x' })).status).to.equal(400);
  });

  it('same content save creates no revision', async () => {
    const id = await createdBy(author, { title: '같음', body: '내용' });
    const response = await patch(author, id, { title: '같음', body: '내용', baseVersion: 1 });

    expect(response.status).to.equal(200);
    expect(response.body.item.version).to.equal(1);
    expect(await revisionsOf(id)).to.have.length(1);
  });

  it('move, permission and archive create no revision', async () => {
    const parentId = await createdBy(author, { title: '부모' });
    const id = await createdBy(author);

    await patch(author, id, { parentId });
    await patch(author, id, { othersPermission: 'read' });
    await patch(author, id, { isArchived: true });

    const page = await WikiPage.qm.getOneById(id);

    expect(page).to.include({ parentId, othersPermission: 'read', version: 1 });
    expect(await revisionsOf(id)).to.have.length(1);
  });

  it('restore creates a new revision with old content', async () => {
    const id = await createdBy(author, { title: '처음', body: '옛 내용' });
    await patch(author, id, { title: '나중', body: '새 내용', baseVersion: 1 });

    const list = await api('get', other, `/api/wiki-pages/${id}/revisions`);

    expect(list.body.items.map(({ version }) => version)).to.deep.equal([2, 1]);
    expect(list.body.items[0]).to.not.have.property('body');
    expect(list.body.included.users.map(({ id: userId }) => userId)).to.include(author.user.id);

    const first = list.body.items[1];
    const shown = await api('get', other, `/api/wiki-page-revisions/${first.id}`);

    expect(shown.body.item).to.include({ body: '옛 내용', title: '처음', wikiPageId: id });

    const restored = await api('post', other, `/api/wiki-page-revisions/${first.id}/restore`, {
      baseVersion: 2,
    });

    expect(restored.status).to.equal(200);
    expect(restored.body.item).to.include({ title: '처음', body: '옛 내용', version: 3 });
    expect(await revisionsOf(id)).to.have.length(3);

    // 내용이 지금과 같아도 되돌리기는 기록에 남는다
    const again = await api('post', other, `/api/wiki-page-revisions/${first.id}/restore`, {
      baseVersion: 3,
    });

    expect(again.body.item.version).to.equal(4);
    expect(await revisionsOf(id)).to.have.length(4);
    expect(
      (await api('post', other, `/api/wiki-page-revisions/${first.id}/restore`, { baseVersion: 1 }))
        .status,
    ).to.equal(409);
  });

  it('restore needs edit rights', async () => {
    const id = await createdBy(author);
    await patch(author, id, { othersPermission: 'read' });
    const [revision] = await revisionsOf(id);

    expect(
      (
        await api('post', other, `/api/wiki-page-revisions/${revision.id}/restore`, {
          baseVersion: 1,
        })
      ).status,
    ).to.equal(403);
  });

  it('archive sets archivedAt and unarchive clears it', async () => {
    const id = await createdBy(author);
    const archived = await patch(author, id, { isArchived: true });

    expect(archived.body.item.isArchived).to.equal(true);
    expect(archived.body.item.archivedAt).to.be.a('string');

    const unarchived = await patch(author, id, { isArchived: false });

    expect(unarchived.body.item.isArchived).to.equal(false);
    expect(unarchived.body.item.archivedAt).to.equal(null);
  });

  it('parent cycle is rejected with 422', async () => {
    const a = await createdBy(author, { title: 'a' });
    const b = await createdBy(author, { title: 'b', parentId: a });
    const c = await createdBy(author, { title: 'c', parentId: b });

    expect((await patch(author, a, { parentId: a })).status).to.equal(422);
    expect((await patch(author, a, { parentId: c })).status).to.equal(422);
    expect((await patch(author, c, { parentId: a })).status).to.equal(200);
    expect((await patch(author, c, { parentId: null })).body.item.parentId).to.equal(null);
  });

  it('parent in another project is rejected', async () => {
    const foreignPage = await WikiPage.qm.createOne({
      projectId: otherFixture.project.id,
      type: 'markdown',
      title: '외부',
      body: '',
      version: 1,
      position: 65536,
    });
    const id = await createdBy(author);

    expect((await patch(author, id, { parentId: foreignPage.id })).status).to.equal(422);
    expect((await create(author, { parentId: foreignPage.id })).status).to.equal(422);
  });

  it('delete with children returns 409', async () => {
    const parentId = await createdBy(author, { title: '부모' });
    const childId = await createdBy(author, { title: '자식', parentId });
    const response = await api('delete', author, `/api/wiki-pages/${parentId}`);

    expect(response.status).to.equal(409);
    expect(response.body.message).to.equal('Wiki page has children');
    expect(await WikiPage.qm.getOneById(parentId)).to.not.equal(null);

    expect((await api('delete', author, `/api/wiki-pages/${childId}`)).status).to.equal(200);
    expect((await api('delete', author, `/api/wiki-pages/${parentId}`)).status).to.equal(200);
    expect(await revisionsOf(childId)).to.have.length(0);
  });

  it('body over 900000 bytes returns 422', async () => {
    const tooLarge = '가'.repeat(300001);
    const fits = '가'.repeat(300000);

    expect(Buffer.byteLength(tooLarge)).to.equal(900003);
    expect((await create(author, { body: tooLarge })).status).to.equal(422);

    const id = await createdBy(author, { body: fits });
    const response = await patch(author, id, { body: tooLarge, baseVersion: 1 });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Body too large');
  });

  it('HTML page body cannot be changed by PATCH', async () => {
    const page = await WikiPage.qm.createOne({
      projectId: fixture.project.id,
      type: 'html',
      title: 'html',
      body: '<p>hi</p>',
      version: 1,
      position: 65536,
      creatorUserId: author.user.id,
    });
    const response = await patch(author, page.id, { body: '<p>x</p>', baseVersion: 1 });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid HTML file');
  });

  it('blank or too long title is rejected', async () => {
    expect((await create(author, { title: '   ' })).status).to.equal(400);
    expect((await create(author, { title: 'a'.repeat(257) })).status).to.equal(400);
    expect((await create(author, { title: 'a'.repeat(256) })).status).to.equal(200);
  });

  it('socket broadcasts omit body', async () => {
    const id = await createdBy(author, { body: '비밀 본문' });
    await patch(author, id, { body: '바뀐 본문', baseVersion: 1 });
    await api('delete', author, `/api/wiki-pages/${id}`);

    const events = broadcasts.filter(({ event }) => event.startsWith('wikiPage'));

    expect(events.map(({ event }) => event)).to.include.members([
      'wikiPageCreate',
      'wikiPageUpdate',
      'wikiPageDelete',
    ]);
    events.forEach(({ room, data }) => {
      expect(room).to.match(/^user:/);
      expect(data.item).to.not.have.property('body');
    });
    expect(new Set(events.map(({ room }) => room))).to.include(`user:${other.user.id}`);
    expect(new Set(events.map(({ room }) => room))).to.not.include(`user:${outsider.user.id}`);
  });

  it('list queries return no body', async () => {
    const id = await createdBy(author, { body: '본문' });

    const pages = await WikiPage.qm.getByProjectId(fixture.project.id);
    const revisions = await WikiPageRevision.qm.getByWikiPageId(id);
    const latest = await WikiPageRevision.qm.getLatestByWikiPageId(id);

    expect(pages.length).to.be.greaterThan(0);
    pages.forEach((page) => expect(page).to.not.have.property('body'));
    revisions.forEach((revision) => expect(revision).to.not.have.property('body'));
    expect(latest).to.not.have.property('body');
    expect(latest.version).to.equal(1);
    expect((await WikiPage.qm.getOneById(id)).body).to.equal('본문');
  });

  it('stale baseVersion with unchanged-looking content does not revert a concurrent save', async () => {
    const id = await createdBy(author, { title: '원본', body: 'v1' });
    await patch(other, id, { body: 'A', baseVersion: 1 });

    // 오래된 baseVersion 으로 원래 title·body 와 isArchived 를 보낸다 -> 409, 본문은 A 그대로
    const response = await patch(author, id, {
      title: '원본',
      body: 'v1',
      baseVersion: 1,
      isArchived: true,
    });
    const page = await WikiPage.qm.getOneById(id);

    expect(response.status).to.equal(409);
    expect(page).to.include({ body: 'A', version: 2, isArchived: false });
  });

  it('revision list and detail carry the page type', async () => {
    const id = await createdBy(author, { body: 'md' });
    const list = await api('get', other, `/api/wiki-pages/${id}/revisions`);

    expect(list.body.items[0]).to.include({ version: 1, type: 'markdown' });

    const shown = await api('get', other, `/api/wiki-page-revisions/${list.body.items[0].id}`);

    expect(shown.body.item).to.include({ type: 'markdown', body: 'md' });
  });

  it('getByIds and getOneSummaryById return no body', async () => {
    const id = await createdBy(author, { body: '큰 본문' });

    const [page] = await WikiPage.qm.getByIds([id]);
    const summary = await WikiPage.qm.getOneSummaryById(id);

    expect(page.id).to.equal(id);
    expect(page).to.not.have.property('body');
    expect(summary).to.include({ id, version: 1 });
    expect(summary).to.not.have.property('body');
  });

  it('child created between the children check and the delete survives', async () => {
    const parentId = await createdBy(author, { title: '부모' });
    const savedGetAttachments = WikiPageAttachment.qm.getByWikiPageId;
    let childId;

    // 하위 검사와 실제 삭제 사이에 다른 요청이 하위 문서를 만든 상황을 흉내 낸다
    WikiPageAttachment.qm.getByWikiPageId = async (wikiPageId) => {
      if (!childId) {
        const child = await WikiPage.qm.createOne({
          projectId: fixture.project.id,
          parentId,
          type: 'markdown',
          title: '경쟁 하위',
          body: '',
          version: 1,
          position: 65536,
          creatorUserId: other.user.id,
        });
        childId = child.id;
      }
      return savedGetAttachments(wikiPageId);
    };

    let response;
    try {
      response = await api('delete', author, `/api/wiki-pages/${parentId}`);
    } finally {
      WikiPageAttachment.qm.getByWikiPageId = savedGetAttachments;
    }

    expect(response.status).to.equal(409);
    expect(response.body.message).to.equal('Wiki page has children');
    expect(await WikiPage.qm.getOneById(childId)).to.not.equal(null);
    expect(await WikiPage.qm.getOneById(parentId)).to.not.equal(null);
  });

  it('concurrent delete of a parent and create of its child never loses the child', async () => {
    const parentId = await createdBy(author, { title: '부모' });
    const [deleted, created] = await Promise.all([
      api('delete', author, `/api/wiki-pages/${parentId}`),
      create(other, { title: '동시 하위', parentId }),
    ]);

    if (created.status === 200) {
      expect(deleted.status).to.equal(409);
      expect(await WikiPage.qm.getOneById(created.body.item.id)).to.not.equal(null);
    } else {
      expect(deleted.status).to.equal(200);
      expect(created.status).to.equal(422);
      expect(created.body.message).to.equal('Invalid parent');
    }
  });

  it('non member admin on an owned project gets 404', async () => {
    const ownerManager = await ProjectManager.create({
      projectId: otherFixture.project.id,
      userId: manager.user.id,
    }).fetch();
    await Project.update({ id: otherFixture.project.id }).set({
      ownerProjectManagerId: ownerManager.id,
    });
    const page = await WikiPage.qm.createOne({
      projectId: otherFixture.project.id,
      type: 'markdown',
      title: '소유 프로젝트',
      body: '',
      version: 1,
      position: 65536,
    });

    expect(
      (await api('get', admin, `/api/projects/${otherFixture.project.id}/wiki-pages`)).status,
    ).to.equal(404);
    expect((await api('get', admin, `/api/wiki-pages/${page.id}`)).status).to.equal(404);
    expect((await api('get', manager, `/api/wiki-pages/${page.id}`)).status).to.equal(200);
  });
});
