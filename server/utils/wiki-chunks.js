/**
 * 위키 의미 검색용 조각 나누기(순수 함수). 문서를 h1~h3 절로 나누고, 긴 절은 문단·길이로 다시 나눈다.
 */

const crypto = require('crypto');

const MAX_CHUNK_CHARS = 1200;
// 문서 하나의 색인 비용(임베딩 시간)을 묶어 두는 한도
const MAX_CHUNKS_PER_PAGE = 64;
const HEADING_SEPARATOR = ' › ';
const SNIPPET_CHARS = 160;
const SNIPPET_LEAD_CHARS = 40;

// 본문은 900KB 까지라, 닫는 짝을 찾아 끝까지 훑는 정규식(이차 시간)은 쓰지 않고 indexOf·한 번 훑기로 찾는다
const MARKDOWN_HEADING_START_REGEX = /^ {0,3}(#{1,3})[ \t]/;
const MARKDOWN_FENCE_REGEX = /^ {0,3}(`{3,}|~{3,})/;

const HTML_DROP_START_REGEX = /<!--|<(head|script|style|template|noscript)\b/gi;
const HTML_HEADING_START_REGEX = /<h([1-3])\b[^<>]*>/gi;
const HTML_BLOCK_TAG_REGEX =
  /<\/?(p|div|br|li|ul|ol|tr|td|th|table|h[1-6]|section|article|blockquote|pre|header|footer|hr)\b[^<>]*>/gi;
const HTML_TAG_REGEX = /<[^<>]*>/g;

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

// from 뒤 첫 닫는 태그 { index, end }. 없으면 null
const findClosingTag = (source, name, from) => {
  const regex = new RegExp(`</${name}\\s*>`, 'gi');
  regex.lastIndex = from;
  const match = regex.exec(source);

  return match && { index: match.index, end: match.index + match[0].length };
};

// 주석과 script·style 등을 지운다. 닫히지 않으면 브라우저처럼 끝까지 지운다
const dropHtmlElements = (source) => {
  const kept = [];
  const regex = new RegExp(HTML_DROP_START_REGEX.source, 'gi');
  let position = 0;
  let match = regex.exec(source);

  while (match) {
    kept.push(source.slice(position, match.index));

    const from = match.index + match[0].length;
    const commentEnd = source.indexOf('-->', from);
    const end = match[1]
      ? findClosingTag(source, match[1], from)?.end
      : commentEnd !== -1 && commentEnd + '-->'.length;

    if (!end) {
      return kept.join('');
    }

    position = end;
    regex.lastIndex = position;
    match = regex.exec(source);
  }

  kept.push(source.slice(position));

  return kept.join('');
};

// 닫힌 h1~h3 만 절 제목으로 본다
const findHtmlHeadings = (source) => {
  const headings = [];
  // 한 번 못 찾은 닫는 태그는 그 뒤에서도 없으니 다시 훑지 않는다
  const missingLevels = new Set();
  const regex = new RegExp(HTML_HEADING_START_REGEX.source, 'gi');
  let match = regex.exec(source);

  while (match) {
    const level = match[1];
    const contentStart = match.index + match[0].length;
    const close = missingLevels.has(level)
      ? null
      : findClosingTag(source, `h${level}`, contentStart);

    if (close) {
      headings.push({
        index: match.index,
        end: close.end,
        text: source.slice(contentStart, close.index),
      });
      regex.lastIndex = close.end;
    } else {
      missingLevels.add(level);
    }

    match = regex.exec(source);
  }

  return headings;
};

const splitHtmlSections = (body) => {
  const source = dropHtmlElements(body);
  const headings = findHtmlHeadings(source);

  const leading = { heading: null, content: htmlToText(source.slice(0, headings[0]?.index)) };

  return [
    leading,
    ...headings.map((heading, i) => ({
      heading: htmlToText(heading.text).replace(/\n+/g, ' ') || null,
      content: htmlToText(source.slice(heading.end, headings[i + 1]?.index ?? source.length)),
    })),
  ];
};

// 제목 글자. 제목 줄이 아니면 undefined. 닫는 # 묶음은 앞이 공백일 때만 뗀다(C# 은 그대로)
const parseMarkdownHeading = (line) => {
  const match = line.match(MARKDOWN_HEADING_START_REGEX);

  if (!match) {
    return undefined;
  }

  const text = line.slice(match[0].length).trim();
  let end = text.length;

  while (end > 0 && text[end - 1] === '#') {
    end -= 1;
  }

  const hasClosingSequence =
    end < text.length && (end === 0 || text[end - 1] === ' ' || text[end - 1] === '\t');

  return hasClosingSequence ? text.slice(0, end).trim() : text;
};

const splitMarkdownSections = (body) => {
  // 줄마다 배열을 복사하면 이차 시간이라, 이 함수 안에서 만든 배열에만 push 한다
  const sections = [];
  let current = { heading: null, lines: [] };
  let fence = null;

  body.split(/\r?\n/).forEach((line) => {
    const fenceMatch = line.match(MARKDOWN_FENCE_REGEX);

    if (fenceMatch) {
      const marker = fenceMatch[1];

      if (!fence) {
        fence = marker;
      } else if (marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null;
      }

      current.lines.push(line);

      return;
    }

    const heading = fence ? undefined : parseMarkdownHeading(line);

    if (heading === undefined) {
      current.lines.push(line);

      return;
    }

    sections.push(current);
    current = { heading: heading || null, lines: [] };
  });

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

const countCodePoints = (text) => Array.from(text).length;

// 문단을 한도 안에서 이어 붙이고, 한도보다 긴 문단은 길이로 자른다
const splitLongContent = (content) => {
  if (countCodePoints(content) <= MAX_CHUNK_CHARS) {
    return [content];
  }

  const pieces = content
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap(splitByLength);

  // 조각이 수십만 개일 수 있어 길이를 숫자로 들고 다니고, 지역 배열에만 push 한다
  const parts = [];
  let lastLength = 0;

  pieces.forEach((piece) => {
    const pieceLength = countCodePoints(piece);
    const mergedLength = lastLength + '\n\n'.length + pieceLength;

    if (parts.length > 0 && mergedLength <= MAX_CHUNK_CHARS) {
      parts[parts.length - 1] = `${parts[parts.length - 1]}\n\n${piece}`;
      lastLength = mergedLength;
    } else {
      parts.push(piece);
      lastLength = pieceLength;
    }
  });

  return parts;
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

  // shortcut: 64개(약 7만 자) 넘는 뒷부분은 색인하지 않는다. 아주 긴 문서를 끝까지 찾아야 하면 한도를 올린다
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
