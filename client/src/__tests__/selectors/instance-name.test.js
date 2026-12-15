/*!
 * 표시 이름 셀렉터: bootstrap 의 instanceName, 없으면 PLANKA
 */

import { selectInstanceName } from '../../selectors/common';

const stateWith = (bootstrap) => ({ common: { bootstrap } });

describe('selectInstanceName', () => {
  it('관리자가 정한 이름을 돌려준다', () => {
    expect(selectInstanceName(stateWith({ instanceName: '우리 팀' }))).toBe('우리 팀');
  });

  it('이름이 없거나 bootstrap 을 아직 받지 않았으면 PLANKA', () => {
    expect(selectInstanceName(stateWith({ instanceName: null }))).toBe('PLANKA');
    expect(selectInstanceName(stateWith({}))).toBe('PLANKA');
    expect(selectInstanceName(stateWith(null))).toBe('PLANKA');
  });
});
