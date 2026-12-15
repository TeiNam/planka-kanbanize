/*!
 * 보드 설정 GitHub 탭(GithubPane) 단위 테스트
 * 동기화가 멈춘 이유 안내와, 다른 보드의 제출 상태가 섞이지 않는지 검증
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

import GithubPane from '../../components/boards/BoardSettingsModal/GithubPane';

let mockState;

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectCurrentModal: (state) => state.modal,
    makeSelectBoardById: () => (state, id) => state.boards[id],
    makeSelectProjectById: () => (state, id) => state.projects[id],
    selectGithubLinkForm: (state) => state.githubLinkForm,
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    linkBoardToGithub: jest.fn(),
    unlinkBoardFromGithub: jest.fn(),
  },
}));

const LINKED_BOARD = {
  id: 'b1',
  projectId: 'p1',
  githubRepository: 'o/r',
  githubSyncedAt: null,
  githubSyncError: null,
};

const renderPane = ({ board = LINKED_BOARD, githubLinkForm, isGithubSyncTokenSet = true } = {}) => {
  mockState = {
    modal: { params: { id: board.id } },
    boards: { [board.id]: board },
    projects: { p1: { id: 'p1', isGithubSyncTokenSet } },
    githubLinkForm: githubLinkForm || { boardId: null, isSubmitting: false, error: null },
  };

  return render(<GithubPane />);
};

describe('GithubPane', () => {
  it('동기화를 멈춘 문제가 있으면 그 이유를 보여준다', () => {
    renderPane({ board: { ...LINKED_BOARD, githubSyncError: 'repositoryReplaced' } });

    expect(screen.getByText('common.githubSyncErrorRepositoryReplaced')).toBeTruthy();
  });

  it('보드 프로젝트에 토큰이 없으면 연결 폼 대신 프로젝트 설정에서 넣으라고 안내한다', () => {
    const { container } = renderPane({
      board: { ...LINKED_BOARD, githubRepository: null },
      isGithubSyncTokenSet: false,
    });

    expect(screen.getByText('common.githubSyncNotConfigured')).toBeTruthy();
    expect(container.querySelector('form')).toBeNull();
  });

  it('보드 프로젝트에 토큰이 있으면 연결 폼을 보인다', () => {
    const { container } = renderPane({ board: { ...LINKED_BOARD, githubRepository: null } });

    expect(screen.queryByText('common.githubSyncNotConfigured')).toBeNull();
    expect(container.querySelector('form')).toBeTruthy();
  });

  it('문제가 없으면 안내를 띄우지 않는다', () => {
    renderPane();

    expect(screen.queryByText(/common\.githubSyncError/)).toBeNull();
  });

  it('다른 보드에서 낸 요청의 오류·제출 중 상태는 이 보드에 보이지 않는다', () => {
    renderPane({
      githubLinkForm: {
        boardId: 'other',
        isSubmitting: true,
        error: { message: 'Repository not accessible' },
      },
    });

    expect(screen.queryByText('common.githubRepositoryNotAccessible')).toBeNull();
    expect(screen.getByRole('button').disabled).toBe(false);
  });

  it('연결 실패: 저장소가 archive 됐다는 서버 오류를 번역해 보여준다', () => {
    renderPane({
      board: { ...LINKED_BOARD, githubRepository: null },
      githubLinkForm: {
        boardId: 'b1',
        isSubmitting: false,
        error: { message: 'Repository archived' },
      },
    });

    expect(screen.getByText('common.githubRepositoryArchived')).toBeTruthy();
  });
});
