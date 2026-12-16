/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import http from './http';
import socket from './socket';

// multipart 로 보낼 때 null·undefined 는 문자열 "null" 이 되므로 뺀다
// 서버(Skipper)는 파일 스트림 앞에 온 텍스트 필드만 믿고 받으므로 file 은 늘 마지막에 둔다
const toUploadData = ({ file, ...data }) => ({
  ...Object.fromEntries(Object.entries(data).filter(([, value]) => value != null)),
  file,
});

/* Actions */

const getWikiPages = (projectId, headers) =>
  socket.get(`/projects/${projectId}/wiki-pages`, undefined, headers);

const getWikiPage = (id, headers) => socket.get(`/wiki-pages/${id}`, undefined, headers);

const createWikiPage = (projectId, data, headers) =>
  socket.post(`/projects/${projectId}/wiki-pages`, data, headers);

const createHtmlWikiPage = (projectId, data, headers) =>
  http.post(`/projects/${projectId}/wiki-pages/html`, toUploadData(data), headers);

const updateWikiPage = (id, data, headers) => socket.patch(`/wiki-pages/${id}`, data, headers);

const replaceWikiPageHtml = (id, data, headers) =>
  http.post(`/wiki-pages/${id}/html`, toUploadData(data), headers);

const deleteWikiPage = (id, headers) => socket.delete(`/wiki-pages/${id}`, undefined, headers);

const getWikiPageRevisions = (id, headers) =>
  socket.get(`/wiki-pages/${id}/revisions`, undefined, headers);

// 본문 의미 검색(제목 거르기와 별개, 서버가 임베더로 찾는다)
const searchWikiPages = (projectId, q, headers) =>
  socket.get(`/projects/${projectId}/wiki-search`, { q }, headers);

const getWikiPageRevision = (id, headers) =>
  socket.get(`/wiki-page-revisions/${id}`, undefined, headers);

const restoreWikiPageRevision = (id, data, headers) =>
  socket.post(`/wiki-page-revisions/${id}/restore`, data, headers);

const createWikiPageAttachment = (wikiPageId, data, headers) =>
  http.post(`/wiki-pages/${wikiPageId}/attachments`, toUploadData(data), headers);

const updateWikiPageAttachment = (id, data, headers) =>
  socket.patch(`/wiki-page-attachments/${id}`, data, headers);

const deleteWikiPageAttachment = (id, headers) =>
  socket.delete(`/wiki-page-attachments/${id}`, undefined, headers);

const createCardWikiPageLink = (cardId, data, headers) =>
  socket.post(`/cards/${cardId}/wiki-page-links`, data, headers);

const deleteCardWikiPageLink = (id, headers) =>
  socket.delete(`/card-wiki-page-links/${id}`, undefined, headers);

export default {
  getWikiPages,
  getWikiPage,
  createWikiPage,
  createHtmlWikiPage,
  updateWikiPage,
  replaceWikiPageHtml,
  deleteWikiPage,
  getWikiPageRevisions,
  getWikiPageRevision,
  searchWikiPages,
  restoreWikiPageRevision,
  createWikiPageAttachment,
  updateWikiPageAttachment,
  deleteWikiPageAttachment,
  createCardWikiPageLink,
  deleteCardWikiPageLink,
};
