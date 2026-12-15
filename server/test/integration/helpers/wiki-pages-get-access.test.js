/**
 * 위키 접근 판정(getAccess)과 위키 테이블 왕복. Postgres 테스트 DB 에서만 돈다.
 */

const { expect } = require('chai');

const { createApiKeyUser, skipUnlessPostgres } = require('../../fixtures/github-sync');

describe('helpers/wiki-pages/get-access', () => {
  let seq = 0;

  before(skipUnlessPostgres);

  const createProject = async (values = {}) => {
    seq += 1;
    return Project.create({ name: `Wiki Access ${seq}`, ...values }).fetch();
  };

  const createBoard = (project) =>
    Board.create({
      projectId: project.id,
      position: 65536,
      name: 'Board',
    }).fetch();

  const getAccess = (project, user) =>
    sails.helpers.wikiPages.getAccess.with({ projectId: project.id, user });

  it('프로젝트 관리자는 관리자이자 멤버', async () => {
    const project = await createProject();
    const { user } = await createApiKeyUser('wiki-manager');
    await ProjectManager.create({ projectId: project.id, userId: user.id });

    const result = await getAccess(project, user);

    expect(result.project.id).to.equal(project.id);
    expect(result.isManager).to.equal(true);
    expect(result.isMember).to.equal(true);
  });

  it('보드 보기 전용 멤버는 멤버이지만 관리자는 아니다', async () => {
    const project = await createProject();
    const board = await createBoard(project);
    const { user } = await createApiKeyUser('wiki-viewer');
    await BoardMembership.create({
      projectId: project.id,
      boardId: board.id,
      userId: user.id,
      role: BoardMembership.Roles.VIEWER,
    });

    const result = await getAccess(project, user);

    expect(result.isManager).to.equal(false);
    expect(result.isMember).to.equal(true);
  });

  it('비멤버는 둘 다 아니다', async () => {
    const project = await createProject();
    const { user } = await createApiKeyUser('wiki-outsider');

    const result = await getAccess(project, user);

    expect(result.isManager).to.equal(false);
    expect(result.isMember).to.equal(false);
  });

  it('공유 프로젝트의 서버 admin 은 관리자', async () => {
    const project = await createProject();
    const { user } = await createApiKeyUser('wiki-admin', User.Roles.ADMIN);

    const result = await getAccess(project, user);

    expect(result.isManager).to.equal(true);
    expect(result.isMember).to.equal(true);
  });

  it('없는 프로젝트는 project null 과 둘 다 false', async () => {
    const { user } = await createApiKeyUser('wiki-missing');

    const result = await sails.helpers.wikiPages.getAccess.with({
      projectId: '999999999',
      user,
    });

    expect(result).to.deep.equal({
      project: null,
      isMember: false,
      isManager: false,
    });
  });

  describe('qm 왕복', () => {
    it('version 이 맞을 때만 updateOne 이 성공한다', async () => {
      const project = await createProject();
      const page = await WikiPage.qm.createOne({
        projectId: project.id,
        type: WikiPage.Types.MARKDOWN,
        title: '문서',
        body: '본문',
        position: 65536,
        version: 1,
      });

      const updated = await WikiPage.qm.updateOne({ id: page.id, version: 1 }, { version: 2 });
      const stale = await WikiPage.qm.updateOne({ id: page.id, version: 1 }, { version: 2 });

      expect(updated.version).to.equal(2);
      expect(stale).to.equal(null);
    });

    it('프로젝트를 지우면 문서·판·첨부·연결이 cascade 로 사라지고, 자식 수를 센다', async () => {
      const project = await createProject();
      const board = await createBoard(project);
      const list = await List.qm.createOne({
        boardId: board.id,
        type: List.Types.BACKLOG,
        position: 65536,
        name: 'Backlog',
      });
      const card = await Card.create({
        boardId: board.id,
        listId: list.id,
        type: Card.Types.PROJECT,
        position: 65536,
        name: '카드',
      }).fetch();
      const { user } = await createApiKeyUser('wiki-cascade');

      const parent = await WikiPage.qm.createOne({
        projectId: project.id,
        creatorUserId: user.id,
        type: WikiPage.Types.MARKDOWN,
        title: '부모',
        body: '',
        position: 65536,
        version: 1,
      });
      const child = await WikiPage.qm.createOne({
        projectId: project.id,
        parentId: parent.id,
        type: WikiPage.Types.HTML,
        title: '자식',
        body: '<p>x</p>',
        position: 65536,
        version: 1,
      });
      const revision = await WikiPageRevision.qm.createOne({
        wikiPageId: child.id,
        version: 1,
        title: '자식',
        body: '<p>x</p>',
        userId: user.id,
      });
      // qm.createOne 은 UploadedFile 참조를 늘리므로 실제 행이 있어야 한다
      const uploadedFile = await UploadedFile.create({
        type: UploadedFile.Types.ATTACHMENT,
        mimeType: null,
        size: 1,
      }).fetch();
      const attachment = await WikiPageAttachment.qm.createOne({
        wikiPageId: child.id,
        creatorUserId: user.id,
        name: 'a.png',
        data: { uploadedFileId: uploadedFile.id, filename: 'a.png' },
      });
      const link = await CardWikiPageLink.qm.createOne({
        cardId: card.id,
        wikiPageId: child.id,
        creatorUserId: user.id,
      });

      expect(await WikiPage.qm.getChildrenCount(parent.id)).to.equal(1);
      expect(await WikiPage.qm.getByProjectId(project.id)).to.have.lengthOf(2);

      // 같은 (카드, 문서) 연결은 E_UNIQUE
      let code = null;
      try {
        await CardWikiPageLink.qm.createOne({
          cardId: card.id,
          wikiPageId: child.id,
        });
      } catch (error) {
        ({ code } = error);
      }
      expect(code).to.equal('E_UNIQUE');

      // 같은 (문서, version) 판은 하나
      let isDuplicateRejected = false;
      try {
        await WikiPageRevision.qm.createOne({
          wikiPageId: child.id,
          version: 1,
          title: 't',
          body: '',
        });
      } catch (error) {
        isDuplicateRejected = true;
      }
      expect(isDuplicateRejected).to.equal(true);

      await Project.qm.deleteOne({ id: project.id });

      expect(await WikiPage.qm.getOneById(parent.id)).to.equal(null);
      expect(await WikiPage.qm.getOneById(child.id)).to.equal(null);
      expect(await WikiPageRevision.qm.getOneById(revision.id)).to.equal(null);
      expect(await WikiPageAttachment.qm.getOneById(attachment.id)).to.equal(null);
      expect(await CardWikiPageLink.qm.getOneById(link.id)).to.equal(null);
    });
  });
});
