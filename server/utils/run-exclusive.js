/**
 * 같은 key 의 비동기 작업을 차례로 실행한다(프로세스 메모리 안에서만).
 * shortcut: 서버 프로세스가 하나라는 전제. 여러 인스턴스로 띄우면 DB 잠금으로 바꿔야 한다.
 */

const createExclusiveRunner = () => {
  const tails = new Map();

  return (key, fn) => {
    const previous = tails.get(key) || Promise.resolve();
    const current = previous.then(() => fn());
    // 다음 작업은 앞 작업의 성공·실패와 상관없이 돈다
    const tail = current.catch(() => {});

    tails.set(key, tail);
    tail.then(() => {
      if (tails.get(key) === tail) {
        tails.delete(key);
      }
    });

    return current;
  };
};

module.exports = {
  createExclusiveRunner,
};
