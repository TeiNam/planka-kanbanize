/**
 * 백로그 리스트 만들기: 보드에 하나만, 늘 맨 왼쪽. 요청한 위치가 맨 왼쪽이 아니면 거절하지 않고 맨 앞에 만든다.
 */

const request = require('supertest');
const { expect } = require('chai');

const { createApiKeyUser, skipUnlessPostgres } = require('../../fixtures/github-sync');

describe('lists: backlog placement', () => {
  let editor;
  let board;
  let savedBroadcast;

  before(skipUnlessPostgres);

  before(async () => {
    editor = await createApiKeyUser('backlog-editor');
    const project = await Project.create({ name: '백로그 위치' }).fetch();
    await ProjectManager.create({ projectId: project.id, userId: editor.user.id });
    board = await Board.create({ projectId: project.id, position: 65536, name: '보드' }).fetch();
    await BoardMembership.create({
      projectId: project.id,
      boardId: board.id,
      userId: editor.user.id,
      role: BoardMembership.Roles.EDITOR,
    }).fetch();
  });

  beforeEach(() => {
    savedBroadcast = sails.sockets.broadcast;
    sails.sockets.broadcast = () => {};
  });

  afterEach(() => {
    sails.sockets.broadcast = savedBroadcast;
  });

  const createList = (body) =>
    request(sails.hooks.http.app)
      .post(`/api/boards/${board.id}/lists`)
      .set('X-Api-Key', editor.apiKey)
      .send(body);

  const topLevelNames = async () =>
    (await List.qm.getByBoardId(board.id))
      .filter((list) => List.KANBAN_TYPES.includes(list.type) && list.parentListId === null)
      .sort((a, b) => a.position - b.position)
      .map(({ name }) => name);

  it('puts a backlog added after other lists at the far left', async () => {
    expect((await createList({ type: 'task', position: 65536, name: '진행' })).status).to.equal(
      200,
    );
    expect((await createList({ type: 'closed', position: 131072, name: '완료' })).status).to.equal(
      200,
    );

    const response = await createList({ type: 'backlog', position: 196608, name: '백로그' });

    expect(response.status).to.equal(200);
    expect(await topLevelNames()).to.deep.equal(['백로그', '진행', '완료']);
  });

  it('still refuses a second backlog', async () => {
    const response = await createList({ type: 'backlog', position: 1, name: '두 번째' });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Backlog list already exists in this board');
  });
});
