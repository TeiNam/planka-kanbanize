const { expect } = require('chai');

const { encrypt, decrypt } = require('../../utils/secret-box');

describe('utils/secret-box', () => {
  const secret = 'test-secret-key';
  const token = 'github_pat_11AAAAAAA0abcdefghijklmnopqrstuvwxyz';

  it('같은 키로 암호화한 값을 되돌린다', () => {
    expect(decrypt(encrypt(token, secret), secret)).to.equal(token);
  });

  it('암호문에 평문이 드러나지 않고, 같은 값도 매번 다르게 암호화한다', () => {
    const first = encrypt(token, secret);

    expect(first).to.not.include(token);
    expect(first).to.not.equal(encrypt(token, secret));
  });

  it('SECRET_KEY 가 바뀌었으면 null', () => {
    expect(decrypt(encrypt(token, secret), 'other-secret')).to.equal(null);
  });

  it('값이 손상됐으면 null', () => {
    const [version, iv, tag, ciphertext] = encrypt(token, secret).split(':');
    const flipped = `${ciphertext[0] === 'A' ? 'B' : 'A'}${ciphertext.slice(1)}`;

    expect(decrypt([version, iv, tag, flipped].join(':'), secret)).to.equal(null);
    expect(decrypt([version, iv, tag.slice(0, 8), ciphertext].join(':'), secret)).to.equal(null);
    expect(decrypt('plain-text', secret)).to.equal(null);
    expect(decrypt('', secret)).to.equal(null);
  });
});
