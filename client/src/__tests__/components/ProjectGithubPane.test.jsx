/*!
 * 프로젝트 설정 GitHub 탭(ProjectSettingsModal/GithubPane) 단위 테스트
 * 그 프로젝트의 토큰은 설정 여부만 보이고, 넣은 토큰을 다듬어 보내며, 서버 오류를 번역해 보여주는지 검증
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import entryActions from '../../entry-actions';
import GithubPane from '../../components/projects/ProjectSettingsModal/GithubPane';

let mockState;
const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector) => selector(mockState),
  useDispatch: () => mockDispatch,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: {
    selectCurrentProject: (state) => state.project,
    selectGithubSyncTokenForm: (state) => state.githubSyncTokenForm,
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    updateProjectGithubSyncToken: jest.fn((projectId, token) => ({
      type: 'GITHUB_SYNC_TOKEN_UPDATE',
      projectId,
      token,
    })),
  },
}));

// 사내 Input.Password 대신 같은 꼴(onChange(event, { value }))의 비밀번호 입력
jest.mock('../../lib/custom-ui', () => {
  function MockPassword({ value, name, onChange }) {
    return (
      <input
        type="password"
        name={name}
        value={value}
        onChange={(event) => onChange(event, { name, value: event.target.value })}
      />
    );
  }

  return { Input: { Password: MockPassword } };
});

const IDLE_FORM = { isSubmitting: false, error: null };

const renderPane = ({ project = {}, githubSyncTokenForm = IDLE_FORM } = {}) => {
  mockState = {
    project: { id: 'p1', isGithubSyncTokenSet: false, ...project },
    githubSyncTokenForm,
  };

  return render(<GithubPane />);
};

describe('프로젝트 설정 GithubPane', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    entryActions.updateProjectGithubSyncToken.mockClear();
  });

  it('토큰이 없으면 없다고 보이고 지우기 버튼은 없다', () => {
    renderPane();

    expect(screen.getByText('common.githubSyncTokenNotSet')).toBeTruthy();
    expect(screen.queryByText('action.githubRemoveSyncToken')).toBeNull();
    expect(screen.getByText('action.save').closest('button').disabled).toBe(true);
  });

  it('붙여 넣은 토큰의 앞뒤 공백·줄바꿈을 잘라 그 프로젝트로 보내고 입력을 비운다', () => {
    const { container } = renderPane();
    const input = container.querySelector('input[type="password"]');

    fireEvent.change(input, { target: { value: '  github_pat_abc\n' } });
    fireEvent.submit(container.querySelector('form'));

    expect(entryActions.updateProjectGithubSyncToken).toHaveBeenCalledWith('p1', 'github_pat_abc');
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('');
  });

  it('토큰이 있으면 값 없이 설정됐다고만 보이고, 지우기는 null 을 보낸다', () => {
    renderPane({ project: { isGithubSyncTokenSet: true } });

    expect(screen.getByText('common.githubSyncTokenSet')).toBeTruthy();
    fireEvent.click(screen.getByText('action.githubRemoveSyncToken'));

    expect(entryActions.updateProjectGithubSyncToken).toHaveBeenCalledWith('p1', null);
  });

  it('GitHub 가 토큰을 거절하면 그 이유를, 모르는 오류는 일반 오류를 보여준다', () => {
    const { unmount } = renderPane({
      githubSyncTokenForm: { isSubmitting: false, error: { message: 'GitHub token rejected' } },
    });
    expect(screen.getByText('common.githubSyncTokenRejected')).toBeTruthy();
    unmount();

    renderPane({ githubSyncTokenForm: { isSubmitting: false, error: { message: 'Boom' } } });
    expect(screen.getByText('common.unknownError')).toBeTruthy();
  });

  it('저장 중에는 저장·지우기를 다시 누를 수 없다', () => {
    renderPane({
      project: { isGithubSyncTokenSet: true },
      githubSyncTokenForm: { isSubmitting: true, error: null },
    });

    expect(screen.getByText('action.githubRemoveSyncToken').closest('button').disabled).toBe(true);
  });
});
