/*!
 * 리스트 만들기 사가: 백로그는 리스트 추가 버튼으로 만들어도 맨 왼쪽(첫 자리)에 넣는다
 */

import { runSaga } from 'redux-saga';

import request from '../../sagas/core/request';
import selectors from '../../selectors';
import { ListTypes } from '../../constants/Enums';
import { createList } from '../../sagas/core/services/lists';

jest.mock('../../sagas/core/services/router', () => ({ goToBoard: jest.fn() }));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../api', () => ({ __esModule: true, default: { createList: jest.fn() } }));
jest.mock('../../sagas/core/request', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('../../sagas/core/requests', () => ({ __esModule: true, default: {} }));
jest.mock('../../selectors', () => ({
  __esModule: true,
  default: { selectNextListPosition: jest.fn() },
}));

const run = (data) =>
  runSaga({ dispatch: () => {}, getState: () => ({}) }, createList, 'b1', data).toPromise();

describe('lists saga createList', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // index 0 이면 맨 앞 자리, 아니면 맨 뒤 자리
    selectors.selectNextListPosition.mockImplementation((_, __, index) =>
      index === 0 ? 32768 : 196608,
    );
    request.mockResolvedValue({ item: { id: 'l1' } });
  });

  it('asks for the first position for a backlog', async () => {
    await run({ type: ListTypes.BACKLOG, name: '백로그' });

    expect(selectors.selectNextListPosition.mock.calls[0][2]).toBe(0);
    expect(request.mock.calls[0][2]).toMatchObject({ type: ListTypes.BACKLOG, position: 32768 });
  });

  it('asks for the last position for other lists', async () => {
    await run({ type: ListTypes.TASK, name: '진행' });

    expect(selectors.selectNextListPosition.mock.calls[0][2]).toBeUndefined();
    expect(request.mock.calls[0][2]).toMatchObject({ position: 196608 });
  });
});
