/**
 * 비밀값(GitHub 토큰 등)을 SECRET_KEY 로 암호화해 DB 에 둔다.
 * 형식: v1:<iv>:<tag>:<암호문> (base64url). AES-256-GCM, 키는 SECRET_KEY 에서 HKDF-SHA256 으로 유도한다.
 */

const crypto = require('crypto');

const VERSION = 'v1';
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
// 같은 SECRET_KEY 로 다른 용도의 키를 만들 때 겹치지 않게 용도를 적는다
const KEY_INFO = 'planka:secret-box:v1';
// 저장소에 공개된 예시 SECRET_KEY(docker-compose·.env.sample). 이 키로 암호화한 값은 DB 백업만으로 풀 수 있다.
const PUBLISHED_SECRETS = ['notsecretkey'];

const deriveKey = (secret) =>
  Buffer.from(crypto.hkdfSync('sha256', secret, Buffer.alloc(0), KEY_INFO, KEY_LENGTH));

const encrypt = (plaintext, secret) => {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, deriveKey(secret), iv, {
    authTagLength: TAG_LENGTH,
  });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

  return [
    VERSION,
    ...[iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString('base64url')),
  ].join(':');
};

// SECRET_KEY 가 바뀌었거나 값이 손상됐으면 null
const decrypt = (payload, secret) => {
  const [version, ...parts] = typeof payload === 'string' ? payload.split(':') : [];

  if (version !== VERSION || parts.length !== 3) {
    return null;
  }

  const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'));

  // 짧은 인증 태그를 받아들이면 위조가 쉬워진다
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    return null;
  }

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, deriveKey(secret), iv, {
      authTagLength: TAG_LENGTH,
    });
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    return null;
  }
};

const isPublishedSecret = (secret) => PUBLISHED_SECRETS.includes(secret);

module.exports = {
  encrypt,
  decrypt,
  isPublishedSecret,
};
