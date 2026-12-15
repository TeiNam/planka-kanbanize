/**
 * 위키 트리 계산(순수 함수). pages 는 한 프로젝트의 문서 배열.
 */

const POSITION_GAP = 65536;
const MAX_TITLE_LENGTH = 256;
const MAX_BODY_BYTES = 900000;
const MAX_HTML_BYTES = 5242880; // 5 MiB

// 새 문서·옮긴 문서가 놓일 자리: 같은 부모 형제 최대값 + 간격(없으면 간격)
const getNextPosition = (pages, parentId) => {
  const positions = pages.filter((page) => page.parentId === parentId).map((page) => page.position);

  return positions.length === 0 ? POSITION_GAP : Math.max(...positions) + POSITION_GAP;
};

// parentId 가 pageId 자신이거나 그 하위면 true (순환 판정)
const isSelfOrDescendant = (pages, pageId, parentId) => {
  const byId = new Map(pages.map((page) => [page.id, page]));
  const visited = new Set();
  let currentId = parentId;

  while (currentId && !visited.has(currentId)) {
    if (currentId === pageId) {
      return true;
    }

    visited.add(currentId);
    currentId = byId.has(currentId) ? byId.get(currentId).parentId : null;
  }

  return false;
};

const isBodyTooLarge = (body) => Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES;

module.exports = {
  POSITION_GAP,
  MAX_TITLE_LENGTH,
  MAX_BODY_BYTES,
  MAX_HTML_BYTES,
  getNextPosition,
  isSelfOrDescendant,
  isBodyTooLarge,
};
