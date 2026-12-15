/**
 * 위키 컨트롤러 공용: 문서를 읽을 수 있는 멤버인지 확인하고 { page, project, isManager } 를 돌려준다.
 * 멤버가 아니면 문서가 있다는 사실도 숨기려고 같은 not found 로 던진다.
 */

// getPage: 문서를 읽는 함수(본문이 필요 없으면 getOneSummaryById)
const getAccessiblePage = async (id, user, getPage = WikiPage.qm.getOneById) => {
  const page = await getPage(id);

  if (!page) {
    throw { wikiPageNotFound: 'Wiki page not found' };
  }

  const { project, isMember, isManager } = await sails.helpers.wikiPages.getAccess.with({
    projectId: page.projectId,
    user,
  });

  if (!isMember) {
    throw { wikiPageNotFound: 'Wiki page not found' };
  }

  return { page, project, isManager };
};

// 첨부와 그 문서(본문 없이)·접근 정보. 없거나 멤버가 아니면 attachmentNotFound
const getAccessibleAttachment = async (id, user) => {
  const attachment = await WikiPageAttachment.qm.getOneById(id);

  if (!attachment) {
    throw { attachmentNotFound: 'Attachment not found' };
  }

  try {
    const access = await getAccessiblePage(
      attachment.wikiPageId,
      user,
      WikiPage.qm.getOneSummaryById,
    );
    return { attachment, ...access };
  } catch (error) {
    throw error.wikiPageNotFound ? { attachmentNotFound: 'Attachment not found' } : error;
  }
};

module.exports = { getAccessiblePage, getAccessibleAttachment };
