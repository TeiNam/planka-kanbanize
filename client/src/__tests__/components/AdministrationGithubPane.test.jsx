/*!
 * 관리 화면 GitHub 탭(AdministrationModal/GithubPane) 단위 테스트
 * 토큰은 설정 여부만 보이고, 환경변수로 정해졌으면 바꿀 수 없으며, 서버 오류를 번역해 보여주는지 검증
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import entryActions from '../../entry-actions';
import GithubPane from '../../components/common/AdministrationModal/GithubPane';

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
    selectConfig: (state) => state.config,
    selectGithubSyncTokenForm: (state) => state.githubSyncTokenForm,
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    updateGithubSyncToken: jest.fn((token) => ({ type: 'GITHUB_SYNC_TOKEN_UPDATE', token })),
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

const renderPane = ({ config = {}, githubSyncTokenForm = IDLE_FORM } = {}) => {
  mockState = {
    config: {
      isGithubSyncTokenSet: false,
      isGithubSyncTokenFromEnvironment: false,
      isGithubSyncTokenStored: false,
      ...config,
    },
    githubSyncTokenForm,
  };

  return render(<GithubPane />);
};

describe('관리 화면 GithubPane', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    entryActions.updateGithubSyncToken.mockClear();
  });

  it('환경변수로 정한 토큰은 바꿀 수 없다고 알리고 입력을 두지 않는다', () => {
    const { container } = renderPane({
      config: { isGithubSyncTokenSet: true, isGithubSyncTokenFromEnvironment: true },
    });

    expect(screen.getByText('common.githubSyncTokenFromEnvironment')).toBeTruthy();
    expect(container.querySelector('input')).toBeNull();
    expect(screen.queryByText('common.githubSyncTokenStoredUnderEnvironment')).toBeNull();
    expect(screen.queryByText('action.githubRemoveSyncToken')).toBeNull();
  });

  it('환경변수로 정했어도 여기서 저장해 둔 토큰이 있으면 알리고 지울 수 있다(환경변수를 빼면 되살아나지 않게)', () => {
    const { container } = renderPane({
      config: {
        isGithubSyncTokenSet: true,
        isGithubSyncTokenFromEnvironment: true,
        isGithubSyncTokenStored: true,
      },
    });

    expect(screen.getByText('common.githubSyncTokenStoredUnderEnvironment')).toBeTruthy();
    expect(container.querySelector('input')).toBeNull();
    fireEvent.click(screen.getByText('action.githubRemoveSyncToken'));

    expect(entryActions.updateGithubSyncToken).toHaveBeenCalledWith(null);
  });

  it('저장된 토큰을 풀 수 없으면(SECRET_KEY 바뀜) 그렇다고 알리고, 새 토큰을 넣거나 지울 수 있다', () => {
    const { container } = renderPane({
      config: { isGithubSyncTokenSet: false, isGithubSyncTokenStored: true },
    });

    expect(screen.getByText('common.githubSyncTokenUndecryptable')).toBeTruthy();
    expect(screen.queryByText('common.githubSyncTokenNotSet')).toBeNull();
    expect(container.querySelector('input[type="password"]')).toBeTruthy();
    fireEvent.click(screen.getByText('action.githubRemoveSyncToken'));

    expect(entryActions.updateGithubSyncToken).toHaveBeenCalledWith(null);
  });

  it('토큰이 없으면 없다고 보이고, 넣은 토큰을 앞뒤 공백 없이 저장한 뒤 입력을 비운다', () => {
    const { container } = renderPane();
    const input = container.querySelector('input[type="password"]');

    expect(screen.getByText('common.githubSyncTokenNotSet')).toBeTruthy();
    expect(screen.queryByText('action.githubRemoveSyncToken')).toBeNull();
    expect(screen.getByText('action.save').closest('button').disabled).toBe(true);

    fireEvent.change(input, { target: { value: '  github_pat_abc  ' } });
    fireEvent.submit(container.querySelector('form'));

    expect(entryActions.updateGithubSyncToken).toHaveBeenCalledWith('github_pat_abc');
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('');
  });

  it('토큰이 있으면 값 없이 설정됐다고만 보이고, 지우기는 null 을 보낸다', () => {
    renderPane({ config: { isGithubSyncTokenSet: true, isGithubSyncTokenStored: true } });

    expect(screen.getByText('common.githubSyncTokenSet')).toBeTruthy();
    fireEvent.click(screen.getByText('action.githubRemoveSyncToken'));

    expect(entryActions.updateGithubSyncToken).toHaveBeenCalledWith(null);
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
      config: { isGithubSyncTokenSet: true, isGithubSyncTokenStored: true },
      githubSyncTokenForm: { isSubmitting: true, error: null },
    });

    expect(screen.getByText('action.githubRemoveSyncToken').closest('button').disabled).toBe(true);
  });
});
