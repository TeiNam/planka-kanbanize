/*!
 * 캘린더 범위 도우미 테스트
 * 전체 캘린더의 프로젝트 선택 기억(localStorage)과 화면 범위로 마감일 거르기
 */

import {
  filterDueCardsInScope,
  loadProjectSelection,
  resolveSelectedProjectIds,
  saveProjectSelection,
} from '../../utils/calendar-scope';

const USER_ID = 'user-1';
const STORAGE_KEY = `calendar:project-selection:${USER_ID}`;

const projects = [
  { id: 'p1', name: 'Alpha', isHidden: false },
  { id: 'p2', name: 'Beta', isHidden: true },
  { id: 'p3', name: 'Gamma', isHidden: false },
];

afterEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
});

describe('resolveSelectedProjectIds', () => {
  it('기억이 없으면 숨김이 아닌 프로젝트만 켜진다(새 프로젝트는 자동으로 들어온다)', () => {
    expect(resolveSelectedProjectIds(projects, {})).toEqual(['p1', 'p3']);
  });

  it('false 로 기억한 프로젝트는 꺼지고, true 로 기억한 숨김 프로젝트는 켜진다', () => {
    expect(resolveSelectedProjectIds(projects, { p1: false, p2: true })).toEqual(['p2', 'p3']);
  });

  it('목록에 없는(지금 볼 수 없는) 프로젝트의 기억은 무시한다', () => {
    expect(resolveSelectedProjectIds(projects, { gone: true })).toEqual(['p1', 'p3']);
  });

  it('모두 끄면 빈 배열이다', () => {
    expect(resolveSelectedProjectIds(projects, { p1: false, p2: false, p3: false })).toEqual([]);
  });
});

describe('loadProjectSelection / saveProjectSelection', () => {
  it('사용자별 키에 JSON 으로 쓰고 다시 읽는다', () => {
    saveProjectSelection(USER_ID, { p1: false, p2: true });

    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY))).toEqual({ p1: false, p2: true });
    expect(loadProjectSelection(USER_ID)).toEqual({ p1: false, p2: true });
    expect(loadProjectSelection('user-2')).toEqual({});
  });

  it('JSON 이 깨졌거나 객체가 아니면 빈 기억이다', () => {
    window.localStorage.setItem(STORAGE_KEY, '{broken');
    expect(loadProjectSelection(USER_ID)).toEqual({});

    window.localStorage.setItem(STORAGE_KEY, '["p1"]');
    expect(loadProjectSelection(USER_ID)).toEqual({});
  });

  it('참·거짓이 아닌 값은 버린다', () => {
    window.localStorage.setItem(STORAGE_KEY, '{"p1":"yes","p2":false,"p3":1}');

    expect(loadProjectSelection(USER_ID)).toEqual({ p2: false });
  });

  it('저장소가 막혀 있어도 읽기는 빈 기억을 주고 쓰기는 던지지 않는다', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(loadProjectSelection(USER_ID)).toEqual({});
    expect(() => saveProjectSelection(USER_ID, { p1: true })).not.toThrow();
  });
});

describe('filterDueCardsInScope', () => {
  const dueCards = [
    { id: 'c1', boardId: 'b1', projectId: 'p1' },
    { id: 'c2', boardId: 'b2', projectId: 'p1' },
    { id: 'c3', boardId: 'b3', projectId: 'p2' },
  ];

  it('프로젝트 범위로 거른다', () => {
    expect(filterDueCardsInScope(dueCards, { projectIds: ['p1'] }).map(({ id }) => id)).toEqual([
      'c1',
      'c2',
    ]);
  });

  it('보드 범위로 거른다', () => {
    expect(filterDueCardsInScope(dueCards, { boardIds: ['b2', 'b3'] }).map(({ id }) => id)).toEqual(
      ['c2', 'c3'],
    );
  });

  it('범위가 비면 아무것도 남지 않는다', () => {
    expect(filterDueCardsInScope(dueCards, { projectIds: [] })).toEqual([]);
  });
});
