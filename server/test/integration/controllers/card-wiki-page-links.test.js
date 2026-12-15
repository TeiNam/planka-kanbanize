/**
 * 카드 ↔ 위키 문서 연결 통합 테스트. Postgres 테스트 DB 에서만 돈다.
 */

const request = require('supertest');
const { expect } = require('chai');

const {
  createApiKeyUser,
  createCard,
  createFixture,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

describe('controllers/card-wiki-page-links', () => {
  let fixture;
  let otherFixture;
  let manager;
  let editor;
  let viewer;
  let partial;
  let card;
  let savedBroadcast;
  let broadcasts;

  before(skipUnlessPostgres);

  const addMember = (board, project, who, role) =>
    BoardMembership.create({
      projectId: project.id,
      boardId: board.id,
      userId: who.user.id,
      role,
    }).fetch();

  before(async () => {
    manager = await createApiKeyUser('cwl-manager');
    editor = await createApiKeyUser('cwl-editor');
    viewer = await createApiKeyUser('cwl-viewer');
    partial = await createApiKeyUser('cwl-partial');
    fixture = await createFixture({ user: manager.user, token: null });
    otherFixture = await createFixture({ user: manager.user, token: null });

    await ProjectManager.create({ projectId: fixture.project.id, userId: manager.user.id });
    await ProjectManager.create({ projectId: otherFixture.project.id, userId: manager.user.id });
    await addMember(fixture.board, fixture.project, editor, BoardMembership.Roles.EDITOR);
    await addMember(fixture.board, fixture.project, viewer, BoardMembership.Roles.VIEWER);
    await addMember(otherFixture.board, otherFixture.project, editor, BoardMembership.Roles.EDITOR);
  });

  beforeEach(async () => {
    broadcasts = [];
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => {
      broadcasts.push({ room, event, data });
    };
    card = await createCard(fixture, fixture.backlog);
  });

  afterEach(() => {
    sails.sockets.broadcast = savedBroadcast;
  });

  const api = (method, { apiKey }, path) =>
    request(sails.hooks.http.app)[method](path).set('X-Api-Key', apiKey);

  const createPage = async (who, project = fixture.project) => {
    const response = await api('post', who, `/api/projects/${project.id}/wiki-pages`).send({
      title: '문서',
    });
    expect(response.status).to.equal(200);
    return response.body.item;
  };

  const link = (who, cardId, wikiPageId) =>
    api('post', who, `/api/cards/${cardId}/wiki-page-links`).send({ wikiPageId });

  it('editor links a card to a page and board show includes link and page summary', async () => {
    const page = await createPage(editor);
    const response = await link(editor, card.id, page.id);

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({
      cardId: card.id,
      wikiPageId: page.id,
      creatorUserId: editor.user.id,
    });
    expect(response.body.item).to.have.all.keys(
      'id',
      'cardId',
      'wikiPageId',
      'creatorUserId',
      'createdAt',
    );
    expect(response.body.included.wikiPages[0]).to.include({ id: page.id, title: '문서' });
    expect(response.body.included.wikiPages[0]).to.not.have.property('body');

    const event = broadcasts.find(({ event: name }) => name === 'cardWikiPageLinkCreate');
    expect(event.room).to.equal(`board:${fixture.board.id}`);
    expect(event.data.item.id).to.equal(response.body.item.id);
    expect(event.data.included.wikiPages[0].id).to.equal(page.id);

    const shown = await api('get', editor, `/api/boards/${fixture.board.id}`);
    expect(shown.status).to.equal(200);
    expect(shown.body.included.cardWikiPageLinks.map(({ id }) => id)).to.include(
      response.body.item.id,
    );
    expect(shown.body.included.wikiPages.map(({ id }) => id)).to.include(page.id);
    shown.body.included.wikiPages.forEach((p) => expect(p).to.not.have.property('body'));
  });

  it('viewer cannot link (403) and non member gets 404', async () => {
    const page = await createPage(editor);

    expect((await link(viewer, card.id, page.id)).status).to.equal(403);
    expect((await link(partial, card.id, page.id)).status).to.equal(404);
    expect((await link(editor, '1', page.id)).status).to.equal(404);
  });

  it('page from another project is rejected (422)', async () => {
    const page = await createPage(manager, otherFixture.project);
    const response = await link(editor, card.id, page.id);

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Card and wiki page are in different projects');
  });

  it('page from a project the requester is not in is hidden (404)', async () => {
    const page = await createPage(manager, otherFixture.project);
    const foreign = await createApiKeyUser('cwl-foreign');
    await addMember(fixture.board, fixture.project, foreign, BoardMembership.Roles.EDITOR);

    const response = await link(foreign, card.id, page.id);

    expect(response.status).to.equal(404);
    expect(response.body.message).to.equal('Wiki page not found');
  });

  it('page show leaves out cards that now live in another project', async () => {
    const page = await createPage(editor);
    await link(editor, card.id, page.id);
    // 카드가 다른 프로젝트로 옮겨진 뒤 남은 연결(이동과 연결 생성이 겹친 경우)
    const foreignCard = await createCard(otherFixture, otherFixture.backlog);
    await CardWikiPageLink.qm.createOne({ cardId: foreignCard.id, wikiPageId: page.id });

    await Promise.all(
      [manager, editor].map(async (who) => {
        const shown = await api('get', who, `/api/wiki-pages/${page.id}`);

        expect(shown.body.included.cards.map(({ id }) => id)).to.deep.equal([card.id]);
        expect(shown.body.included.cardLinks.map(({ cardId }) => cardId)).to.deep.equal([card.id]);
      }),
    );
  });

  it('missing page returns 404 Wiki page not found', async () => {
    const response = await link(editor, card.id, '1');

    expect(response.status).to.equal(404);
    expect(response.body.message).to.equal('Wiki page not found');
  });

  it('duplicate link returns 409', async () => {
    const page = await createPage(editor);
    await link(editor, card.id, page.id);
    const response = await link(editor, card.id, page.id);

    expect(response.status).to.equal(409);
    expect(response.body.message).to.equal('Wiki page already linked');
  });

  it('editor deletes a link; viewer cannot', async () => {
    const page = await createPage(editor);
    const { item } = (await link(editor, card.id, page.id)).body;

    expect((await api('delete', viewer, `/api/card-wiki-page-links/${item.id}`)).status).to.equal(
      403,
    );
    expect((await api('delete', partial, `/api/card-wiki-page-links/${item.id}`)).status).to.equal(
      404,
    );

    broadcasts.length = 0;
    const response = await api('delete', editor, `/api/card-wiki-page-links/${item.id}`);
    expect(response.status).to.equal(200);
    expect(response.body.item.id).to.equal(item.id);
    expect(await CardWikiPageLink.qm.getOneById(item.id)).to.equal(null);

    const event = broadcasts.find(({ event: name }) => name === 'cardWikiPageLinkDelete');
    expect(event.room).to.equal(`board:${fixture.board.id}`);
    expect(event.data.item.id).to.equal(item.id);
  });

  it('page show includes only cards on boards the user can see', async () => {
    const secondBoard = await Board.create({
      projectId: fixture.project.id,
      position: 131072,
      name: 'Second',
    }).fetch();
    const secondList = await List.qm.createOne({
      boardId: secondBoard.id,
      type: List.Types.BACKLOG,
      position: 65536,
      name: 'B',
    });
    const hiddenCard = await createCard({ ...fixture, board: secondBoard }, secondList);
    await addMember(secondBoard, fixture.project, manager, BoardMembership.Roles.EDITOR);
    await addMember(secondBoard, fixture.project, partial, BoardMembership.Roles.EDITOR);
    await addMember(fixture.board, fixture.project, partial, BoardMembership.Roles.VIEWER);
    // partial 은 두 보드 모두 멤버 -> 둘 다 보인다. 한쪽만 멤버인 사용자는 따로 만든다
    const onlyFirst = await createApiKeyUser('cwl-only-first');
    await addMember(fixture.board, fixture.project, onlyFirst, BoardMembership.Roles.EDITOR);

    const page = await createPage(editor);
    await link(editor, card.id, page.id);
    await CardWikiPageLink.qm.createOne({ cardId: hiddenCard.id, wikiPageId: page.id });

    const asOnlyFirst = await api('get', onlyFirst, `/api/wiki-pages/${page.id}`);
    expect(asOnlyFirst.body.included.cards.map(({ id }) => id)).to.deep.equal([card.id]);
    expect(asOnlyFirst.body.included.cardLinks).to.have.length(1);
    expect(asOnlyFirst.body.included.cards[0]).to.have.all.keys('id', 'boardId', 'listId', 'name');

    const asManager = await api('get', manager, `/api/wiki-pages/${page.id}`);
    expect(asManager.body.included.cards.map(({ id }) => id)).to.have.members([
      card.id,
      hiddenCard.id,
    ]);
    expect(asManager.body.included.cardLinks).to.have.length(2);
  });

  it('moving card to another project removes its links', async () => {
    const page = await createPage(editor);
    const { item } = (await link(editor, card.id, page.id)).body;
    broadcasts.length = 0;

    const response = await api('patch', editor, `/api/cards/${card.id}`).send({
      boardId: otherFixture.board.id,
      listId: otherFixture.backlog.id,
      position: 65536,
    });

    expect(response.status).to.equal(200);
    expect(await CardWikiPageLink.qm.getByCardId(card.id)).to.have.length(0);
    const event = broadcasts.find(({ event: name }) => name === 'cardWikiPageLinkDelete');
    expect(event.room).to.equal(`board:${fixture.board.id}`);
    expect(event.data.item.id).to.equal(item.id);
  });

  it('moving card within the same project keeps its links', async () => {
    const secondBoard = await Board.create({
      projectId: fixture.project.id,
      position: 196608,
      name: 'Third',
    }).fetch();
    const secondList = await List.qm.createOne({
      boardId: secondBoard.id,
      type: List.Types.BACKLOG,
      position: 65536,
      name: 'B',
    });
    await addMember(secondBoard, fixture.project, editor, BoardMembership.Roles.EDITOR);
    const page = await createPage(editor);
    await link(editor, card.id, page.id);

    const response = await api('patch', editor, `/api/cards/${card.id}`).send({
      boardId: secondBoard.id,
      listId: secondList.id,
      position: 65536,
    });

    expect(response.status).to.equal(200);
    expect(await CardWikiPageLink.qm.getByCardId(card.id)).to.have.length(1);
  });

  it('duplicating a card does not copy links', async () => {
    const page = await createPage(editor);
    await link(editor, card.id, page.id);

    const response = await api('post', editor, `/api/cards/${card.id}/duplicate`).send({
      position: 131072,
    });

    expect(response.status).to.equal(200);
    expect(await CardWikiPageLink.qm.getByCardId(response.body.item.id)).to.have.length(0);
    expect(await CardWikiPageLink.qm.getByCardId(card.id)).to.have.length(1);
  });

  it('deleting the page removes links', async () => {
    const page = await createPage(editor);
    await link(editor, card.id, page.id);

    expect((await api('delete', editor, `/api/wiki-pages/${page.id}`)).status).to.equal(200);
    expect(await CardWikiPageLink.qm.getByCardId(card.id)).to.have.length(0);
  });
});
