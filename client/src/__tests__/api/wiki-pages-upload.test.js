/*!
 * 위키 업로드 API: 서버가 텍스트 필드를 놓치지 않도록 file 은 늘 마지막 키다
 */

import http from '../../api/http';
import api from '../../api/wiki-pages';

jest.mock('../../api/socket', () => ({ __esModule: true, default: {} }));
jest.mock('../../api/http', () => ({ __esModule: true, default: { post: jest.fn() } }));

const file = { name: 'a.html' };
const lastKey = (data) => Object.keys(data).pop();

describe('wiki-pages upload api', () => {
  it('HTML 만들기·바꾸기·첨부는 file 을 마지막에 보내고 빈 값은 뺀다', () => {
    api.createHtmlWikiPage('p1', { file, title: 'T', parentId: null });
    api.replaceWikiPageHtml('w1', { file, baseVersion: 3 });
    api.createWikiPageAttachment('w1', { file, name: 'n' });

    const bodies = http.post.mock.calls.map(([, data]) => data);

    bodies.forEach((data) => expect(lastKey(data)).toBe('file'));
    expect(Object.keys(bodies[0])).toEqual(['title', 'file']);
    expect(Object.keys(bodies[1])).toEqual(['baseVersion', 'file']);
    expect(Object.keys(bodies[2])).toEqual(['name', 'file']);
  });
});
