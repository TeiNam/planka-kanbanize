/**
 * 위키 의미 검색용 조각 나누기(순수 함수). 문서를 h1~h3 절로 나누고, 긴 절은 문단·길이로 다시 나눈다.
 */

const crypto = require('crypto');

const MAX_CHUNK_CHARS = 1200;
// 임베더 한 요청 한도(MAX_TEXTS)와 같게 둬서 문서 하나를 요청 한 번에 색인한다
const MAX_CHUNKS_PER_PAGE = 64;
const HEADING_SEPARATOR = ' › ';
const SNIPPET_CHARS = 160;
const SNIPPET_LEAD_CHARS = 40;

const MARKDOWN_HEADING_REGEX = /^ {0,3}(#{1,3})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
const MARKDOWN_FENCE_REGEX = /^ {0,3}(`{3,}|~{3,})/;

const HTML_DROP_REGEX =
  /<(head|script|style|template|noscript)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi;
const HTML_HEADING_REGEX = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
const HTML_BLOCK_TAG_REGEX =
  /<\/?(p|div|br|li|ul|ol|tr|td|th|table|h[1-6]|section|article|blockquote|pre|header|footer|hr)\b[^>]*>/gi;
const HTML_TAG_REGEX = /<[^>]*>/g;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

const decodeEntities = (text) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const codePoint =
        entity[1] === 'x' || entity[1] === 'X'
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);

      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match;
    }

    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });

// 태그를 걷어 낸 문단들을 빈 줄로 잇는다
const htmlToText = (fragment) =>
  decodeEntities(fragment.replace(HTML_BLOCK_TAG_REGEX, '\n\n').replace(HTML_TAG_REGEX, ''))
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');

const splitHtmlSections = (body) => {
  const source = body.replace(HTML_DROP_REGEX, '');
  const headings = [...source.matchAll(HTML_HEADING_REGEX)];

  const leading = { heading: null, content: htmlToText(source.slice(0, headings[0]?.index)) };

  return [
    leading,
    ...headings.map((match, i) => ({
      heading: htmlToText(match[2]).replace(/\n+/g, ' ') || null,
      content: htmlToText(
        source.slice(match.index + match[0].length, headings[i + 1]?.index ?? source.length),
      ),
    })),
  ];
};

const splitMarkdownSections = (body) => {
  const { sections, current } = body.split(/\r?\n/).reduce(
    (state, line) => {
      const fence = line.match(MARKDOWN_FENCE_REGEX);

      if (fence) {
        const marker = fence[1];
        const isClosing =
          state.fence && marker[0] === state.fence[0] && marker.length >= state.fence.length;
        let nextFence = marker;

        if (state.fence) {
          nextFence = isClosing ? null : state.fence;
        }

        return {
          ...state,
          fence: nextFence,
          current: { ...state.current, lines: [...state.current.lines, line] },
        };
      }

      const heading = !state.fence && line.match(MARKDOWN_HEADING_REGEX);

      if (heading) {
        return {
          ...state,
          sections: [...state.sections, state.current],
          current: { heading: heading[2].trim(), lines: [] },
        };
      }

      return { ...state, current: { ...state.current, lines: [...state.current.lines, line] } };
    },
    { sections: [], current: { heading: null, lines: [] }, fence: null },
  );

  return [...sections, current].map(({ heading, lines }) => ({
    heading,
    content: lines.join('\n').trim(),
  }));
};

// 코드 포인트 단위로 잘라 한글·이모지가 반쪽 나지 않게 한다
const splitByLength = (text) => {
  const chars = Array.from(text);

  return Array.from({ length: Math.ceil(chars.length / MAX_CHUNK_CHARS) }, (_, i) =>
    chars.slice(i * MAX_CHUNK_CHARS, (i + 1) * MAX_CHUNK_CHARS).join(''),
  );
};

// 문단을 한도 안에서 이어 붙이고, 한도보다 긴 문단은 길이로 자른다
const splitLongContent = (content) => {
  if (Array.from(content).length <= MAX_CHUNK_CHARS) {
    return [content];
  }

  const pieces = content
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap(splitByLength);

  return pieces.reduce((parts, piece) => {
    const last = parts[parts.length - 1];
    const merged = last === undefined ? piece : `${last}\n\n${piece}`;

    return last !== undefined && Array.from(merged).length <= MAX_CHUNK_CHARS
      ? [...parts.slice(0, -1), merged]
      : [...parts, piece];
  }, []);
};

const buildEmbedText = (title, heading, content) => {
  const label = heading ? `${title}${HEADING_SEPARATOR}${heading}` : title;

  return content ? `${label}\n\n${content}` : label;
};

const hash = (text) => crypto.createHash('sha256').update(text).digest('hex');

const toChunk = (title, { heading, content }, chunkIndex) => {
  const embedText = buildEmbedText(title, heading, content);

  return { chunkIndex, heading, content, embedText, contentHash: hash(embedText) };
};

/**
 * @param {{ type: 'markdown' | 'html', title: string, body: string }} page
 * @returns {{ chunkIndex: number, heading: string | null, content: string, embedText: string, contentHash: string }[]}
 */
const splitIntoChunks = ({ type, title, body }) => {
  const sections =
    type === 'html' ? splitHtmlSections(body || '') : splitMarkdownSections(body || '');

  const parts = sections
    .filter(({ content }) => content)
    .flatMap(({ heading, content }) =>
      splitLongContent(content).map((piece) => ({ heading, content: piece })),
    );

  // shortcut: 64개 넘는 뒷부분은 색인하지 않는다. 아주 긴 문서를 다 찾아야 하면 여러 요청으로 나눠 색인
  const kept =
    parts.length > 0 ? parts.slice(0, MAX_CHUNKS_PER_PAGE) : [{ heading: null, content: '' }];

  return kept.map((part, i) => toChunk(title, part, i));
};

/**
 * 검색 결과에 보일 본문 일부. 질의 단어가 보이면 그 앞부터, 아니면 처음부터 160자.
 * @param {string} content
 * @param {string} query
 * @returns {string}
 */
const buildSnippet = (content, query) => {
  const text = Array.from(content.replace(/\s+/g, ' ').trim());
  const lowered = text.join('').toLowerCase();
  const positions = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => Array.from(word).length >= 2)
    .map((word) => lowered.indexOf(word))
    .filter((index) => index >= 0);
  // indexOf 는 UTF-16 위치라 코드 포인트 위치로 바꾼다
  const matchAt =
    positions.length > 0 ? Array.from(lowered.slice(0, Math.min(...positions))).length : 0;
  const start = Math.max(0, matchAt - SNIPPET_LEAD_CHARS);
  const end = start + SNIPPET_CHARS;

  return `${start > 0 ? '…' : ''}${text.slice(start, end).join('')}${end < text.length ? '…' : ''}`;
};

module.exports = {
  MAX_CHUNK_CHARS,
  MAX_CHUNKS_PER_PAGE,
  splitIntoChunks,
  buildSnippet,
};
