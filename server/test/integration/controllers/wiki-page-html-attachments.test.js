/**
 * 위키 HTML 문서 업로드와 문서 첨부 통합 테스트. Postgres 테스트 DB 에서만 돈다.
 */

const request = require('supertest');
const { expect } = require('chai');

const {
  createApiKeyUser,
  createFixture,
  skipUnlessPostgres,
} = require('../../fixtures/github-sync');
const { getAccessibleAttachment } = require('../../../utils/wiki-access');

const MAX_HTML_BYTES = 5242880;

describe('controllers/wiki-page-html-attachments', () => {
  let fixture;
  let manager;
  let author;
  let other;
  let outsider;

  before(skipUnlessPostgres);

  before(async () => {
    manager = await createApiKeyUser('wikih-manager');
    author = await createApiKeyUser('wikih-author');
    other = await createApiKeyUser('wikih-other');
    outsider = await createApiKeyUser('wikih-outsider');
    fixture = await createFixture({ user: manager.user, token: null });

    await ProjectManager.create({ projectId: fixture.project.id, userId: manager.user.id });
    await Promise.all(
      [author, other].map(({ user }) =>
        BoardMembership.create({
          projectId: fixture.project.id,
          boardId: fixture.board.id,
          userId: user.id,
          role: BoardMembership.Roles.EDITOR,
        }).fetch(),
      ),
    );
  });

  const api = (method, { apiKey }, path) =>
    request(sails.hooks.http.app)[method](path).set('X-Api-Key', apiKey);

  const uploadHtml = (who, html, filename = 'r.html', fields = {}) => {
    let req = api('post', who, `/api/projects/${fixture.project.id}/wiki-pages/html`);
    Object.entries(fields).forEach(([key, value]) => {
      req = req.field(key, value);
    });
    return req.attach('file', Buffer.isBuffer(html) ? html : Buffer.from(html), filename);
  };

  const replaceHtml = (who, id, html, baseVersion, filename = 'r.html') =>
    api('post', who, `/api/wiki-pages/${id}/html`)
      .field('baseVersion', String(baseVersion))
      .attach('file', Buffer.from(html), filename);

  const createHtmlPage = async (who, fields) => {
    const response = await uploadHtml(who, '<p>hi</p>', 'r.html', fields);
    expect(response.status).to.equal(200);
    return response.body.item;
  };

  const attach = (who, pageId, content = 'hello', filename = 'a.txt', fields = {}) => {
    let req = api('post', who, `/api/wiki-pages/${pageId}/attachments`);
    Object.entries(fields).forEach(([key, value]) => {
      req = req.field(key, value);
    });
    return req.attach('file', Buffer.from(content), filename);
  };

  const createAttachment = async (who, pageId, ...rest) => {
    const response = await attach(who, pageId, ...rest);
    expect(response.status).to.equal(200);
    return response.body.item;
  };

  it('member uploads html page; list and sockets omit body', async () => {
    const html = '<!doctype html><html><body><script>1</script>한글</body></html>';
    const broadcasts = [];
    const saved = sails.sockets.broadcast;
    sails.sockets.broadcast = (room, event, data) => broadcasts.push({ room, event, data });

    let response;
    try {
      response = await uploadHtml(author, html, 'report.html', { title: '보고서' });
    } finally {
      sails.sockets.broadcast = saved;
    }

    expect(response.status).to.equal(200);
    expect(response.body.item).to.include({ type: 'html', title: '보고서', version: 1 });
    expect(response.body.item.body).to.equal(html);
    expect(broadcasts.some(({ event }) => event === 'wikiPageCreate')).to.equal(true);
    broadcasts.forEach(({ data }) => expect(JSON.stringify(data)).to.not.contain('한글'));

    const list = await api('get', other, `/api/projects/${fixture.project.id}/wiki-pages`);
    expect(list.body.items.find(({ id }) => id === response.body.item.id)).to.not.have.property(
      'body',
    );

    const shown = await api('get', other, `/api/wiki-pages/${response.body.item.id}`);
    expect(shown.body.item.body).to.equal(html);
  });

  it('title defaults to file name without extension', async () => {
    const page = await createHtmlPage(author);
    expect(page.title).to.equal('r');

    const htm = (await uploadHtml(author, '<p>x</p>', '회의록.htm')).body.item;
    expect(htm.title).to.equal('회의록');
  });

  it('non-html file is rejected with 422 Invalid HTML file', async () => {
    const response = await uploadHtml(author, 'plain', 'r.txt');

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid HTML file');
  });

  it('html over 5 MiB is rejected with 422 Body too large', async () => {
    const response = await uploadHtml(author, Buffer.alloc(MAX_HTML_BYTES + 1, 'a'));

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Body too large');
  });

  it('html with a NUL character is rejected with 422 Invalid HTML file', async () => {
    const response = await uploadHtml(author, '<p>a\u0000b</p>');

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid HTML file');

    const page = await createHtmlPage(author);
    const replaced = await replaceHtml(author, page.id, '<p>\u0000</p>', 1);

    expect(replaced.status).to.equal(422);
    expect(replaced.body.message).to.equal('Invalid HTML file');
  });

  it('attachment access lookup does not load the page body', async () => {
    const page = await createHtmlPage(author);
    const attachment = await createAttachment(author, page.id);
    const access = await getAccessibleAttachment(attachment.id, other.user);

    expect(access.attachment.id).to.equal(attachment.id);
    expect(access.page.id).to.equal(page.id);
    expect(access.page).to.not.have.property('body');
  });

  it('non member cannot upload html page (404)', async () => {
    const response = await uploadHtml(outsider, '<p>x</p>');
    expect(response.status).to.equal(404);
  });

  it('replace html creates a new revision; stale baseVersion 409', async () => {
    const page = await createHtmlPage(author);

    const replaced = await replaceHtml(other, page.id, '<p>v2</p>', 1);
    expect(replaced.status).to.equal(200);
    expect(replaced.body.item).to.include({ version: 2, body: '<p>v2</p>' });
    expect(await WikiPageRevision.qm.getByWikiPageId(page.id)).to.have.length(2);

    const stale = await replaceHtml(author, page.id, '<p>v3</p>', 1);
    expect(stale.status).to.equal(409);
    expect(stale.body.message).to.equal('Wiki page changed');
  });

  it('replace html on markdown page returns 422 Not an HTML page', async () => {
    const created = await api(
      'post',
      author,
      `/api/projects/${fixture.project.id}/wiki-pages`,
    ).send({ title: 'md' });
    const response = await replaceHtml(author, created.body.item.id, '<p>x</p>', 1);

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Not an HTML page');
  });

  it('replace html needs edit rights', async () => {
    const page = await createHtmlPage(author);
    await api('patch', author, `/api/wiki-pages/${page.id}`).send({ othersPermission: 'read' });

    expect((await replaceHtml(other, page.id, '<p>x</p>', 1)).status).to.equal(403);
  });

  it('PATCH body on html page returns 422 Invalid HTML file', async () => {
    const page = await createHtmlPage(author);
    const response = await api('patch', author, `/api/wiki-pages/${page.id}`).send({
      body: 'x',
      baseVersion: 1,
    });

    expect(response.status).to.equal(422);
    expect(response.body.message).to.equal('Invalid HTML file');
  });

  it('attachment upload, rename and delete need edit rights', async () => {
    const page = await createHtmlPage(author);
    await api('patch', author, `/api/wiki-pages/${page.id}`).send({ othersPermission: 'read' });

    expect((await attach(other, page.id)).status).to.equal(403);

    const item = await createAttachment(author, page.id, 'hello', 'a.txt', { name: '설명서' });
    expect(item).to.include({ wikiPageId: page.id, name: '설명서', creatorUserId: author.user.id });
    expect(item.data).to.include({ filename: 'a.txt', size: 5 });
    expect(item.data.url).to.contain(`/wiki-page-attachments/${item.id}/download/a.txt`);
    expect(item.data).to.not.have.property('uploadedFileId');

    expect(
      (await api('patch', other, `/api/wiki-page-attachments/${item.id}`).send({ name: 'x' }))
        .status,
    ).to.equal(403);
    const renamed = await api('patch', author, `/api/wiki-page-attachments/${item.id}`).send({
      name: '새 이름',
    });
    expect(renamed.status).to.equal(200);
    expect(renamed.body.item.name).to.equal('새 이름');

    const shown = await api('get', other, `/api/wiki-pages/${page.id}`);
    expect(shown.body.included.attachments.map(({ id }) => id)).to.deep.equal([item.id]);

    expect((await api('delete', other, `/api/wiki-page-attachments/${item.id}`)).status).to.equal(
      403,
    );
    expect((await api('delete', author, `/api/wiki-page-attachments/${item.id}`)).status).to.equal(
      200,
    );
    expect(await WikiPageAttachment.qm.getOneById(item.id)).to.equal(null);
  });

  it('member downloads attachment; non member cannot (404)', async () => {
    const page = await createHtmlPage(author);
    const item = await createAttachment(author, page.id, 'hello', 'a.txt');
    const path = `/wiki-page-attachments/${item.id}/download/a.txt`;

    const ok = await api('get', other, path);
    expect(ok.status).to.equal(200);
    expect(ok.headers['x-content-type-options']).to.equal('nosniff');
    expect((await api('get', outsider, path)).status).to.equal(404);
  });

  it('html attachment is served as attachment with nosniff', async () => {
    const page = await createHtmlPage(author);
    const item = await createAttachment(author, page.id, '<script>1</script>', 'x.html');
    const response = await api('get', other, `/wiki-page-attachments/${item.id}/download/x.html`);

    expect(response.status).to.equal(200);
    expect(response.headers['content-disposition']).to.match(/^attachment/);
    expect(response.headers['x-content-type-options']).to.equal('nosniff');
  });

  it('svg attachment is served as attachment with nosniff', async () => {
    const page = await createHtmlPage(author);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><script/></svg>';
    const item = await createAttachment(author, page.id, svg, 'x.svg');
    const response = await api('get', other, `/wiki-page-attachments/${item.id}/download/x.svg`);

    expect(response.headers['content-disposition']).to.match(/^attachment/);
    expect(response.headers['x-content-type-options']).to.equal('nosniff');
  });

  it('deleting a page releases attachment files', async () => {
    const page = await createHtmlPage(author);
    const item = await createAttachment(author, page.id, 'bye', 'b.txt');
    const { uploadedFileId } = (await WikiPageAttachment.qm.getOneById(item.id)).data;

    expect((await UploadedFile.findOne({ id: uploadedFileId })).referencesTotal).to.equal(1);
    expect((await api('delete', author, `/api/wiki-pages/${page.id}`)).status).to.equal(200);

    const file = await UploadedFile.findOne({ id: uploadedFileId });
    expect(!file || file.referencesTotal === null).to.equal(true);
  });

  // 파일 이름의 # ? % 는 내려받기 URL 을 깨뜨리므로 올릴 때 막는다
  ['보고서#1.html', 'a?b.html', '100%.html'].forEach((filename) => {
    it(`html upload with "${filename}" is rejected with 422 Invalid file name`, async () => {
      const response = await uploadHtml(author, '<p>x</p>', filename);
      expect(response.status).to.equal(422);
      expect(response.body.message).to.equal('Invalid file name');
    });
  });

  it('html replace and attachment with forbidden file name are rejected', async () => {
    const page = await createHtmlPage(author);

    const replaced = await replaceHtml(author, page.id, '<p>y</p>', page.version, '새#판.html');
    expect(replaced.status).to.equal(422);
    expect(replaced.body.message).to.equal('Invalid file name');

    const attached = await attach(author, page.id, 'x', '#1-회의록.pdf');
    expect(attached.status).to.equal(422);
    expect(attached.body.message).to.equal('Invalid file name');
    expect(await WikiPageAttachment.qm.getByWikiPageId(page.id)).to.have.length(0);
  });

  it('korean and spaced file names are still accepted', async () => {
    const page = await createHtmlPage(author);
    const item = await createAttachment(author, page.id, 'x', '회의 메모 (최종).txt');
    expect(item.name.normalize('NFC')).to.equal('회의 메모 (최종).txt'.normalize('NFC'));
  });

  it('project cleanup releases wiki attachment files', async () => {
    const project = await Project.create({ name: 'wiki cleanup' }).fetch();
    const page = await WikiPage.create({
      projectId: project.id,
      type: 'markdown',
      title: 't',
      body: '',
      version: 1,
      position: 65536,
    }).fetch();
    const uploaded = await UploadedFile.create({
      type: UploadedFile.Types.ATTACHMENT,
      mimeType: null,
      size: 1,
    }).fetch();
    await WikiPageAttachment.qm.createOne({
      wikiPageId: page.id,
      name: 'n',
      data: { uploadedFileId: uploaded.id, filename: 'n.txt', size: 1 },
    });

    await sails.helpers.projects.deleteRelated(project);

    expect(await WikiPageAttachment.qm.getByWikiPageId(page.id)).to.have.length(0);
    const file = await UploadedFile.findOne({ id: uploaded.id });
    expect(!file || file.referencesTotal === null).to.equal(true);
  });
});
