/*!
 * 위키 화면 유틸 테스트: 본문 크기 검사(JSON 직렬화 포함), 원본 내려받기
 */

import {
  collectHeadings,
  downloadHtmlBody,
  filterTreeByTitle,
  findTreePath,
  getHtmlFileErrorKey,
  hasForbiddenFileNameChars,
  isBodyTooLarge,
} from '../../components/wiki/wiki-utils';

describe('wiki-utils', () => {
  it('hasForbiddenFileNameChars blocks # ? % only', () => {
    ['보고서#1.html', 'a?b.txt', '100%.pdf'].forEach((name) => {
      expect(hasForbiddenFileNameChars(name)).toBe(true);
    });
    ['회의 메모 (최종).txt', 'report-v2_final.html', '[초안] 계획.md'].forEach((name) => {
      expect(hasForbiddenFileNameChars(name)).toBe(false);
    });
  });

  it('getHtmlFileErrorKey rejects forbidden characters before upload', () => {
    const file = new File(['<p>x</p>'], '보고서#1.html', { type: 'text/html' });

    expect(getHtmlFileErrorKey(file)).toBe('common.wikiFileNameInvalid');
  });

  it('collectHeadings reads h1-h3 in order with their levels', () => {
    const container = document.createElement('div');
    container.innerHTML =
      // Markdown 렌더러는 제목 안에 같은 글을 담은 숨은 앵커를 넣는다
      '<h1>개요</h1><p>x</p>' +
      '<h2 id="api"><a class="yfm-anchor" aria-hidden="true"><span>API 규칙</span></a>API 규칙</h2>' +
      '<h3>세부</h3><h4>무시</h4><h2>두 번째</h2>';

    const headings = collectHeadings(container);

    expect(headings.map(({ text, level }) => [text, level])).toEqual([
      ['개요', 1],
      ['API 규칙', 2],
      ['세부', 3],
      ['두 번째', 2],
    ]);
    expect(headings[1].element.tagName).toBe('H2');
  });

  it('isBodyTooLarge counts the JSON-serialized size sent over the socket', () => {
    // 줄바꿈은 원문 1바이트, JSON 에서는 \\n 2바이트
    const newlines = '\n'.repeat(450001);

    expect(new TextEncoder().encode(newlines).length).toBe(450001);
    expect(isBodyTooLarge(newlines)).toBe(true);
    expect(isBodyTooLarge('\n'.repeat(450000))).toBe(false);
    expect(isBodyTooLarge('가'.repeat(300001))).toBe(true);
    expect(isBodyTooLarge('가'.repeat(300000))).toBe(false);
  });

  it('downloadHtmlBody revokes the object URL only after the click is handled', () => {
    jest.useFakeTimers();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      downloadHtmlBody({ title: 'Report', body: '<p>x</p>' });

      expect(click).toHaveBeenCalled();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      jest.runAllTimers();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      jest.useRealTimers();
    }
  });

  describe('트리 경로·검색', () => {
    const node = (id, title, children = [], parentId = null) => ({
      page: { id, title, parentId },
      children,
    });
    const tree = [
      node('a', '온보딩 가이드', [
        node('a1', '개발 환경', [node('a1x', 'Docker 설치', [], 'a1')], 'a'),
        node('a2', '배포 절차', [], 'a'),
      ]),
      node('b', '회의록'),
    ];
    const titles = (nodes) => nodes.map(({ page, children }) => [page.title, titles(children)]);

    it('findTreePath 는 루트부터 대상의 상위까지 문서를 돌려준다', () => {
      expect(findTreePath(tree, 'a1x').map(({ id }) => id)).toEqual(['a', 'a1']);
      expect(findTreePath(tree, 'a')).toEqual([]);
      expect(findTreePath(tree, 'none')).toEqual([]);
    });

    it('findTreePath 는 트리에서 잘려 따로 놓인 하위 트리도 parentId 로 이어 붙이고 순환은 끊는다', () => {
      const split = [
        node('a', '온보딩'),
        node('a2', '옛 절차', [node('a2x', '하위', [], 'a2')], 'a'),
      ];
      expect(findTreePath(split, 'a2x').map(({ id }) => id)).toEqual(['a', 'a2']);

      const cycle = [node('x', '엑스', [], 'y'), node('y', '와이', [], 'x')];
      expect(findTreePath(cycle, 'x').map(({ id }) => id)).toEqual(['y']);
    });

    it('filterTreeByTitle 은 맞는 문서와 그 상위만 남기고 원본은 그대로 둔다', () => {
      expect(titles(filterTreeByTitle(tree, 'docker'))).toEqual([
        ['온보딩 가이드', [['개발 환경', [['Docker 설치', []]]]]],
      ]);
      expect(titles(filterTreeByTitle(tree, '  회의 '))).toEqual([['회의록', []]]);
      expect(filterTreeByTitle(tree, '없는 말')).toEqual([]);
      expect(tree[0].children).toHaveLength(2);
    });

    it('상위가 맞으면 하위 전체를 보여 주고, 빈 검색어는 트리를 그대로 돌려준다', () => {
      expect(titles(filterTreeByTitle(tree, '온보딩'))[0][1]).toHaveLength(2);
      expect(filterTreeByTitle(tree, '   ')).toBe(tree);
    });
  });
});
