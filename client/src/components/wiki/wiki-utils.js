/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

// 서버와 같은 한도: Markdown 본문 UTF-8 바이트, HTML 파일 바이트
export const MAX_BODY_BYTES = 900000;
export const MAX_HTML_FILE_BYTES = 5242880;
export const MAX_TITLE_LENGTH = 256;

const HTML_FILE_NAME_REGEX = /\.html?$/i;
// 서버와 같은 규칙: 내려받기 URL 을 깨뜨리는 글자
const FORBIDDEN_FILE_NAME_REGEX = /[#?%]/;
const TOC_HEADING_SELECTOR = 'h1, h2, h3';
const HEADING_ANCHOR_SELECTOR = '.yfm-anchor';

const getByteLength = (text) => new TextEncoder().encode(text).length;

// 감싸는 따옴표 두 개는 빼고 센다(서버 한도와 같은 본문이 막히지 않게)
const JSON_QUOTES_BYTES = 2;

// 저장은 소켓(JSON)으로 가므로 줄바꿈·따옴표가 이스케이프된 크기도 본다
export const isBodyTooLarge = (body) =>
  getByteLength(body) > MAX_BODY_BYTES ||
  getByteLength(JSON.stringify(body)) - JSON_QUOTES_BYTES > MAX_BODY_BYTES;

export const hasForbiddenFileNameChars = (name) => FORBIDDEN_FILE_NAME_REGEX.test(name || '');

// 올리기 전에 막을 이유가 있으면 문구 키를 돌려준다
export const getHtmlFileErrorKey = (file) => {
  if (!HTML_FILE_NAME_REGEX.test(file.name) && file.type !== 'text/html') {
    return 'common.wikiHtmlFileInvalid';
  }

  if (hasForbiddenFileNameChars(file.name)) {
    return 'common.wikiFileNameInvalid';
  }

  if (file.size > MAX_HTML_FILE_BYTES) {
    return 'common.wikiHtmlFileTooLarge';
  }

  return null;
};

export const countTreeNodes = (nodes) =>
  nodes.reduce((total, { children }) => total + 1 + countTreeNodes(children), 0);

export const findTreeNode = (nodes, id) => {
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];

    if (node.page.id === id) {
      return node;
    }

    const found = findTreeNode(node.children, id);

    if (found) {
      return found;
    }
  }

  return null;
};

const flattenTreePages = (nodes) =>
  nodes.flatMap(({ page, children }) => [page, ...flattenTreePages(children)]);

// 루트부터 대상 문서의 상위까지(대상 제외). 없거나 최상위면 빈 배열.
// 아카이브로 잘려 따로 놓인 하위 트리도 이어지도록 트리 모양 대신 parentId 를 거슬러 올라간다(순환은 끊는다)
export const findTreePath = (nodes, id) => {
  const pagesById = new Map(flattenTreePages(nodes).map((page) => [page.id, page]));

  const collect = (page, visitedIds) => {
    const parent = pagesById.get(page.parentId);

    if (!parent || visitedIds.has(parent.id)) {
      return [];
    }

    return [...collect(parent, new Set([...visitedIds, parent.id])), parent];
  };

  const target = pagesById.get(id);

  return target ? collect(target, new Set([target.id])) : [];
};

export const filterTreeByTitle = (nodes, query) => {
  const needle = query.trim().toLowerCase();

  if (!needle) {
    return nodes;
  }

  const filter = (items) =>
    items.reduce((result, node) => {
      if (node.page.title.toLowerCase().includes(needle)) {
        return [...result, node];
      }

      const children = filter(node.children);
      return children.length > 0 ? [...result, { ...node, children }] : result;
    }, []);

  return filter(nodes);
};

// 들여쓰기 깊이를 붙여 펼친 목록. excludeId 문서와 그 하위는 뺀다(옮길 곳 후보)
export const flattenTree = (nodes, excludeId, depth = 0) =>
  nodes.flatMap(({ page, children }) =>
    page.id === excludeId ? [] : [{ page, depth }, ...flattenTree(children, excludeId, depth + 1)],
  );

// HTML 문서 본문을 그대로 파일로 내려받는다
export const downloadHtmlBody = ({ title, body }) => {
  const url = URL.createObjectURL(new Blob([body], { type: 'text/html' }));
  const link = document.createElement('a');

  link.href = url;
  link.download = `${title}.html`;
  link.click();
  // 바로 해제하면 일부 브라우저에서 내려받기가 시작되기 전에 URL 이 사라진다
  setTimeout(() => URL.revokeObjectURL(url), 0);
};

// 렌더된 본문에서 목차용 제목(h1~h3)을 순서대로 읽는다. 렌더러가 넣은 숨은 앵커 글은 뺀다
export const collectHeadings = (container) =>
  Array.from(container.querySelectorAll(TOC_HEADING_SELECTOR)).map((element) => {
    const clone = element.cloneNode(true);
    clone.querySelectorAll(HEADING_ANCHOR_SELECTOR).forEach((anchor) => anchor.remove());

    return {
      element,
      level: Number(element.tagName.slice(1)),
      text: clone.textContent.trim(),
    };
  });
