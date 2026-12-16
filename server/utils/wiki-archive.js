/**
 * 위키 아카이브 판정(순수 함수). 클라이언트 selectors/wiki-pages.js 와 같은 규칙.
 */

// 조상 중 하나라도 아카이브면 그 문서도 사실상 아카이브다
const getEffectivelyArchivedIds = (pages) => {
  const byId = new Map(pages.map((page) => [page.id, page]));

  const isArchived = (page, visited) => {
    if (page.isArchived) {
      return true;
    }

    const parent = byId.get(page.parentId);

    if (!parent || visited.has(parent.id)) {
      return false;
    }

    return isArchived(parent, new Set([...visited, page.id]));
  };

  return new Set(
    pages.filter((page) => isArchived(page, new Set([page.id]))).map((page) => page.id),
  );
};

module.exports = {
  getEffectivelyArchivedIds,
};
