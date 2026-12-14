/*!
 * GithubIssueLink 컴포넌트 단위 테스트
 * 카드에 연결된 GitHub 이슈 링크와 반영 대기 안내를 검증
 */

import React from 'react';
import { render, screen } from '@testing-library/react';

import GithubIssueLink from '../../components/cards/CardModal/GithubIssueLink';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key.replace('common.', '')],
}));

const ISSUE = { repository: 'o/r', number: 7, state: 'open', pending: false };

describe('GithubIssueLink', () => {
  it('githubIssue가 없으면 아무것도 렌더링하지 않는다', () => {
    const { container } = render(<GithubIssueLink githubIssue={null} />);

    expect(container.innerHTML).toBe('');
  });

  it('링크 주소·새 탭·문구', () => {
    render(<GithubIssueLink githubIssue={ISSUE} />);

    const link = screen.getByRole('link');

    expect(link.getAttribute('href')).toBe('https://github.com/o/r/issues/7');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.textContent).toContain('GitHub #7');
    expect(screen.queryByText('githubSyncPending')).toBeNull();
  });

  it('pending이면 안내 문구를 보여준다', () => {
    render(<GithubIssueLink githubIssue={{ ...ISSUE, pending: true }} />);

    expect(screen.getByText('githubSyncPending')).toBeTruthy();
  });
});
