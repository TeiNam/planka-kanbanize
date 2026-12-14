/**
 * 카드 생성·수정 헬퍼가 GitHub 동기화를 요청하는지(훅 연결) 확인한다.
 * Postgres 테스트 DB 에서만 돈다(실행법은 github-sync-sync-card.test.js 머리말).
 */

const { expect } = require('chai');

const {
  createGithubUser,
  createFixture: createGithubFixture,
  createCard,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');

describe('helpers/cards → github-sync 훅 연결', () => {
  let user;
  let calls;
  let savedHelper;

  before(skipUnlessPostgres);

  before(async () => {
    user = await createGithubUser();
  });

  beforeEach(() => {
    calls = [];
    savedHelper = sails.helpers.githubSync.scheduleCardSync;
    // 실제 동기화 대신 요청만 기록한다
    sails.helpers.githubSync.scheduleCardSync = {
      with: (inputs) => {
        calls.push(inputs);
      },
    };
  });

  afterEach(() => {
    sails.helpers.githubSync.scheduleCardSync = savedHelper;
  });

  const createFixture = () => createGithubFixture({ user });

  const updateCard = (fixture, card, list, values) =>
    sails.helpers.cards.updateOne.with({
      record: card,
      values,
      project: fixture.project,
      board: fixture.board,
      list,
      actorUser: user,
    });

  it('카드를 만들면 동기화를 요청한다', async () => {
    const fixture = await createFixture();

    const card = await sails.helpers.cards.createOne.with({
      project: fixture.project,
      values: {
        board: fixture.board,
        list: fixture.task,
        position: 65536,
        name: '새 카드',
        type: Card.Types.PROJECT,
        creatorUser: user,
      },
    });

    expect(calls).to.deep.equal([{ cardId: card.id }]);
  });

  it('리스트를 옮기면 사람이 옮긴 것으로(isListChanged: true) 요청한다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.backlog);

    await updateCard(fixture, card, fixture.backlog, { list: fixture.task, position: 65536 });

    expect(calls).to.deep.equal([{ cardId: card.id, isListChanged: true }]);
  });

  it('이름만 바꾸면 isListChanged: false 로 요청한다', async () => {
    const fixture = await createFixture();
    const card = await createCard(fixture, fixture.task);

    await updateCard(fixture, card, fixture.task, { name: '새 이름' });

    expect(calls).to.deep.equal([{ cardId: card.id, isListChanged: false }]);
  });
});
