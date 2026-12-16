/**
 * 테스트용 가짜 임베더(planka-embedder 와 같은 /embed 계약). 단어마다 128차원 원-핫 벡터를 주므로
 * 질의 단어가 문서에 많이 있을수록 MaxSim 이 커진다.
 */

const http = require('http');
const crypto = require('crypto');

const DIMS = 128;

const toTokenVector = (token) => {
  const index = crypto.createHash('md5').update(token).digest().readUInt32BE(0) % DIMS;

  return Array.from({ length: DIMS }, (_, i) => (i === index ? 1 : 0));
};

const embedText = (text) => {
  const tokens = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || ['empty'];

  return tokens.map(toTokenVector);
};

/**
 * @param {{ beforeRespond?: (body) => Promise<object | void> }} options
 * @returns {Promise<{ url: string, requests: object[], setDown: (isDown: boolean) => void, setRevision: (revision: string) => void, close: () => Promise<void> }>}
 */
const startStubEmbedder = async ({ beforeRespond } = {}) => {
  const requests = [];
  let isDown = false;
  let hook = beforeRespond;
  let revision = 'test';

  const server = http.createServer((req, res) => {
    let raw = '';

    req.on('data', (chunk) => {
      raw += chunk;
    });

    req.on('end', async () => {
      if (isDown) {
        res.writeHead(503).end();
        return;
      }

      if (req.method === 'GET' && req.url === '/health') {
        res
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify({ model: 'stub', revision, dims: DIMS }));
        return;
      }

      const body = JSON.parse(raw);
      requests.push(body);

      // hook 이 객체를 돌려주면 그것을 응답으로 쓴다(잘못된 응답 흉내)
      const replaced = hook ? await hook(body) : undefined;

      res.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify(
          replaced || {
            model: 'stub',
            revision,
            embeddings: body.texts.map(embedText),
          },
        ),
      );
    });
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    setDown: (value) => {
      isDown = value;
    },
    setBeforeRespond: (value) => {
      hook = value;
    },
    // 임베더 이미지를 새 모델로 바꾼 상황
    setRevision: (value) => {
      revision = value;
    },
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
      }),
  };
};

module.exports = {
  startStubEmbedder,
};
