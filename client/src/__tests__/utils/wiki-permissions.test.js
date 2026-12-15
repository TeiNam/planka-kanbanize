/*!
 * 위키 권한 판정 테스트 (서버 utils/wiki-permissions 와 같은 규칙)
 */

import {
  canEditWikiPage,
  canDeleteWikiPage,
  canChangeWikiPagePermission,
} from '../../utils/wiki-permissions';

const AUTHOR = '1';
const OTHER = '2';
const page = (othersPermission) => ({ creatorUserId: AUTHOR, othersPermission });

describe('wiki-permissions', () => {
  it('관리자는 read 문서도 편집·삭제할 수 있다', () => {
    const args = { page: page('read'), userId: OTHER, isManager: true };

    expect(canEditWikiPage(args)).toBe(true);
    expect(canDeleteWikiPage(args)).toBe(true);
  });

  it('작성자는 read 문서도 편집·삭제할 수 있다', () => {
    const args = { page: page('read'), userId: AUTHOR, isManager: false };

    expect(canEditWikiPage(args)).toBe(true);
    expect(canDeleteWikiPage(args)).toBe(true);
  });

  it('다른 멤버는 edit 문서는 편집만 된다', () => {
    const args = { page: page('edit'), userId: OTHER, isManager: false };

    expect(canEditWikiPage(args)).toBe(true);
    expect(canDeleteWikiPage(args)).toBe(false);
  });

  it('다른 멤버는 read 문서를 편집·삭제할 수 없다', () => {
    const args = { page: page('read'), userId: OTHER, isManager: false };

    expect(canEditWikiPage(args)).toBe(false);
    expect(canDeleteWikiPage(args)).toBe(false);
  });

  it('작성자가 없는 문서는 null 작성자로 오인되지 않고, 권한 바꾸기는 삭제와 같다', () => {
    const args = { page: { creatorUserId: null, othersPermission: 'read' }, userId: OTHER };

    expect(canEditWikiPage(args)).toBe(false);
    expect(canDeleteWikiPage(args)).toBe(false);
    expect(canChangeWikiPagePermission).toBe(canDeleteWikiPage);
  });
});
