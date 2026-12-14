const { expect } = require('chai');

const { createExclusiveRunner } = require('../../utils/run-exclusive');

const defer = () => {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
};

describe('run-exclusive', () => {
  it('같은 key는 차례로 실행', async () => {
    const runExclusive = createExclusiveRunner();
    const events = [];
    const gate = defer();

    const first = runExclusive('k', async () => {
      events.push('s1');
      await gate.promise;
      events.push('e1');
    });
    const second = runExclusive('k', async () => {
      events.push('s2');
      events.push('e2');
    });

    await new Promise(setImmediate);
    expect(events).to.deep.equal(['s1']);

    gate.resolve();
    await Promise.all([first, second]);
    expect(events).to.deep.equal(['s1', 'e1', 's2', 'e2']);
  });

  it('다른 key는 동시에 실행', async () => {
    const runExclusive = createExclusiveRunner();
    const events = [];
    const gate = defer();

    const first = runExclusive('a', async () => {
      events.push('s1');
      await gate.promise;
      events.push('e1');
    });
    await runExclusive('b', async () => {
      events.push('s2');
    });

    expect(events).to.deep.equal(['s1', 's2']);

    gate.resolve();
    await first;
  });

  it('앞 작업이 실패해도 다음 작업은 실행되고, 실패는 호출한 쪽에 전달된다', async () => {
    const runExclusive = createExclusiveRunner();

    const first = runExclusive('k', async () => {
      throw new Error('boom');
    });
    const second = runExclusive('k', async () => 'ok');

    const error = await first.catch((e) => e);
    expect(error.message).to.equal('boom');
    expect(await second).to.equal('ok');
  });
});
