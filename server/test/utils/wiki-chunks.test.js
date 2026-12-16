/**
 * 위키 의미 검색용 조각 나누기(순수 함수).
 */

const { expect } = require('chai');

const {
  MAX_CHUNK_CHARS,
  MAX_CHUNKS_PER_PAGE,
  splitIntoChunks,
  buildSnippet,
} = require('../../utils/wiki-chunks');
const { getEffectivelyArchivedIds } = require('../../utils/wiki-archive');

const markdown = (title, body) => splitIntoChunks({ type: 'markdown', title, body });
const html = (title, body) => splitIntoChunks({ type: 'html', title, body });

describe('utils/wiki-chunks', () => {
  it('splits markdown on h1-h3 and keeps text before the first heading', () => {
    const chunks = markdown(
      '배포',
      '머리말\n\n# 준비\n서버 점검\n## 실행\n명령 실행\n#### 깊은 절\n세부',
    );

    expect(chunks.map(({ heading, content }) => [heading, content])).to.deep.equal([
      [null, '머리말'],
      ['준비', '서버 점검'],
      ['실행', '명령 실행\n#### 깊은 절\n세부'],
    ]);
    expect(chunks.map(({ chunkIndex }) => chunkIndex)).to.deep.equal([0, 1, 2]);
  });

  it('ignores headings inside code fences', () => {
    const chunks = markdown('스크립트', '# 설명\n```sh\n# 주석이지 제목 아님\necho hi\n```\n끝');

    expect(chunks).to.have.length(1);
    expect(chunks[0].heading).to.equal('설명');
    expect(chunks[0].content).to.include('# 주석이지 제목 아님');
  });

  it('drops empty sections', () => {
    const chunks = markdown('목차', '# 빈 절\n\n# 내용 있는 절\n본문');

    expect(chunks.map(({ heading }) => heading)).to.deep.equal(['내용 있는 절']);
    expect(chunks[0].chunkIndex).to.equal(0);
  });

  it('turns an empty document into one title chunk', () => {
    const chunks = markdown('빈 문서', '# 제목만\n\n');

    expect(chunks).to.have.length(1);
    expect(chunks[0]).to.include({
      chunkIndex: 0,
      heading: null,
      content: '',
      embedText: '빈 문서',
    });
  });

  it('builds embed text from the page title, heading and content', () => {
    const [chunk] = markdown('배포 가이드', '# 롤백\n이전 이미지로 되돌린다');

    expect(chunk.embedText).to.equal('배포 가이드 › 롤백\n\n이전 이미지로 되돌린다');
  });

  it('includes the title in the content hash', () => {
    const [a] = markdown('문서 A', '# 절\n같은 본문');
    const [b] = markdown('문서 B', '# 절\n같은 본문');
    const [c] = markdown('문서 A', '# 절\n같은 본문');

    expect(a.contentHash).to.match(/^[0-9a-f]{64}$/);
    expect(a.contentHash).to.not.equal(b.contentHash);
    expect(a.contentHash).to.equal(c.contentHash);
  });

  it('splits long sections on paragraphs, then on length', () => {
    const paragraph = '가'.repeat(MAX_CHUNK_CHARS - 10);
    const huge = '나'.repeat(MAX_CHUNK_CHARS * 2 + 5);
    const chunks = markdown('긴 문서', `# 절\n${paragraph}\n\n${paragraph}\n\n${huge}`);

    expect(chunks.length).to.equal(5);
    chunks.forEach((chunk) => {
      expect(chunk.heading).to.equal('절');
      expect(chunk.content.length).to.be.at.most(MAX_CHUNK_CHARS);
    });
    expect(chunks.map(({ content }) => content).join('')).to.equal(
      `${paragraph}${paragraph}${huge}`,
    );
  });

  it(`keeps at most ${MAX_CHUNKS_PER_PAGE} chunks per page`, () => {
    const body = Array.from(
      { length: MAX_CHUNKS_PER_PAGE + 5 },
      (_, i) => `# 절 ${i}\n본문 ${i}`,
    ).join('\n');

    expect(markdown('많은 절', body)).to.have.length(MAX_CHUNKS_PER_PAGE);
  });

  // 본문 한도(900KB)에서도 저장 경로가 막히지 않도록, 백트래킹·복사로 이차 시간이 되는 입력들
  const ADVERSARIAL_SIZE = 200000;
  const TIME_LIMIT_MS = 300;

  [
    ['markdown', 'many short lines', 'a\n'.repeat(ADVERSARIAL_SIZE / 2)],
    ['markdown', 'a heading with trailing spaces', `# a${' '.repeat(ADVERSARIAL_SIZE)}b`],
    ['markdown', 'a heading with many hashes', `# a ${'#'.repeat(ADVERSARIAL_SIZE)}b`],
    ['markdown', 'many blank-ish paragraphs', '\n \n'.repeat(ADVERSARIAL_SIZE / 3)],
    ['html', 'unclosed angle brackets', '<'.repeat(ADVERSARIAL_SIZE)],
    ['html', 'unclosed block tags', '<p'.repeat(ADVERSARIAL_SIZE / 2)],
    ['html', 'unclosed script tags', '<script'.repeat(ADVERSARIAL_SIZE / 7)],
    ['html', 'unclosed comments', '<!--'.repeat(ADVERSARIAL_SIZE / 4)],
    ['html', 'unclosed headings', '<h1>a'.repeat(ADVERSARIAL_SIZE / 5)],
  ].forEach(([type, label, body]) => {
    it(`splits ${type} with ${label} in linear time`, () => {
      const startedAt = Date.now();

      splitIntoChunks({ type, title: '큰 문서', body });

      expect(Date.now() - startedAt).to.be.below(TIME_LIMIT_MS);
    });
  });

  it('strips a closing hash sequence from markdown headings', () => {
    const chunks = markdown('문서', '# 제목 ##\n내용\n## C# #\n본문\n### #\n끝');

    expect(chunks.map(({ heading }) => heading)).to.deep.equal(['제목', 'C#', null]);
  });

  it('keeps html text around unclosed tags and drops unclosed scripts to the end', () => {
    const chunks = html('문서', '<p>a < b</p><h2>절<h2>본문<script>secret');

    expect(chunks.map(({ content }) => content)).to.deep.equal(['a < b\n\n절\n\n본문']);
  });

  it('strips script/style and tags from html and splits on h1-h3', () => {
    const chunks = html(
      '보고서',
      '<html><head><style>h1 { color: red }</style><script>alert("x")</script></head>' +
        '<body><p>요약 &amp; 개요</p><h2 class="t">결과</h2><p>성능이 <b>2배</b></p><p>좋아졌다</p>' +
        '<h4>부록</h4><div>표&nbsp;1</div></body></html>',
    );

    expect(chunks.map(({ heading, content }) => [heading, content])).to.deep.equal([
      [null, '요약 & 개요'],
      ['결과', '성능이 2배\n\n좋아졌다\n\n부록\n\n표 1'],
    ]);
  });
});

describe('utils/wiki-chunks buildSnippet', () => {
  it('returns short content as it is, with whitespace collapsed', () => {
    expect(buildSnippet('이미지 태그\n\n  롤백 절차', '롤백')).to.equal('이미지 태그 롤백 절차');
  });

  it('starts a little before the first matching query word', () => {
    const content = `${'가'.repeat(100)} 롤백 ${'나'.repeat(300)}`;
    const snippet = buildSnippet(content, '롤백 절차');

    expect(snippet.startsWith('…')).to.equal(true);
    expect(snippet.endsWith('…')).to.equal(true);
    expect(snippet).to.include('롤백');
    expect(Array.from(snippet).length).to.equal(160 + 2);
  });

  it('starts at the beginning when no query word matches', () => {
    const snippet = buildSnippet('다'.repeat(200), '없는말');

    expect(snippet).to.equal(`${'다'.repeat(160)}…`);
  });
});

describe('utils/wiki-archive', () => {
  it('treats pages under an archived ancestor as archived', () => {
    const pages = [
      { id: '1', parentId: null, isArchived: false },
      { id: '2', parentId: '1', isArchived: true },
      { id: '3', parentId: '2', isArchived: false },
      { id: '4', parentId: '3', isArchived: false },
      { id: '5', parentId: '1', isArchived: false },
    ];

    expect([...getEffectivelyArchivedIds(pages)].sort()).to.deep.equal(['2', '3', '4']);
  });

  it('does not loop on a parent cycle', () => {
    const pages = [
      { id: '1', parentId: '2', isArchived: false },
      { id: '2', parentId: '1', isArchived: false },
    ];

    expect(getEffectivelyArchivedIds(pages).size).to.equal(0);
  });
});
