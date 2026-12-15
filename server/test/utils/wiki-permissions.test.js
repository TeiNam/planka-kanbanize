/**
 * 위키 권한 판정(순수 함수).
 */

const { expect } = require('chai');

const {
  canEditWikiPage,
  canDeleteWikiPage,
  canChangeWikiPagePermission,
} = require('../../utils/wiki-permissions');

describe('utils/wiki-permissions', () => {
  const AUTHOR = '1';
  const OTHER = '2';
  const page = (othersPermission) => ({
    creatorUserId: AUTHOR,
    othersPermission,
  });

  it('관리자는 read 문서도 편집·삭제할 수 있다', () => {
    const args = { page: page('read'), userId: OTHER, isManager: true };

    expect(canEditWikiPage(args)).to.equal(true);
    expect(canDeleteWikiPage(args)).to.equal(true);
  });

  it('작성자는 read 문서도 편집·삭제할 수 있다', () => {
    const args = { page: page('read'), userId: AUTHOR, isManager: false };

    expect(canEditWikiPage(args)).to.equal(true);
    expect(canDeleteWikiPage(args)).to.equal(true);
  });

  it('다른 멤버는 edit 문서는 편집만 된다', () => {
    const args = { page: page('edit'), userId: OTHER, isManager: false };

    expect(canEditWikiPage(args)).to.equal(true);
    expect(canDeleteWikiPage(args)).to.equal(false);
  });

  it('다른 멤버는 read 문서를 편집·삭제할 수 없다', () => {
    const args = { page: page('read'), userId: OTHER, isManager: false };

    expect(canEditWikiPage(args)).to.equal(false);
    expect(canDeleteWikiPage(args)).to.equal(false);
  });

  it('작성자가 없는(탈퇴한) 문서는 null 작성자로 오인되지 않는다', () => {
    const args = {
      page: { creatorUserId: null, othersPermission: 'read' },
      userId: OTHER,
    };

    expect(canEditWikiPage(args)).to.equal(false);
    expect(canDeleteWikiPage(args)).to.equal(false);
  });

  it('권한 바꾸기는 삭제와 같은 결과다', () => {
    expect(canChangeWikiPagePermission).to.equal(canDeleteWikiPage);
  });
});
