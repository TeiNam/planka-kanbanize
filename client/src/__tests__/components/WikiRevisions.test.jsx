/*!
 * WikiRevisions 단위 테스트
 * 판에는 종류가 없으므로 문서 종류로 그린다: HTML 문서의 판은 격리된 iframe 으로.
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import WikiRevisions from '../../components/wiki/WikiRevisions';

jest.mock('react-redux', () => ({
  useSelector: () => 'token',
  useDispatch: () => jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    // 서버 판 상세처럼 type 을 싣지 않은 응답(옛 서버)도 문서 종류로 그려야 한다
    getWikiPageRevision: jest.fn(() =>
      Promise.resolve({ item: { id: 'r1', version: 1, title: 'Report', body: '<p>old</p>' } }),
    ),
  },
}));

jest.mock(
  '../../components/common/Markdown',
  () =>
    function MockMarkdown({ children }) {
      return <div data-testid="markdown">{children}</div>;
    },
);

jest.mock(
  '../../components/common/TimeAgo',
  () =>
    function MockTimeAgo() {
      return <span>time</span>;
    },
);

describe('WikiRevisions', () => {
  it('HTML 문서의 판은 sandbox iframe 으로 그린다', async () => {
    render(
      <WikiRevisions
        page={{ id: 'w1', type: 'html', version: 2 }}
        revisions={[{ id: 'r1', version: 1, userId: 'u1', createdAt: '2026-12-15T00:00:00.000Z' }]}
        usersById={{}}
        isError={false}
        canEdit={false}
        onClose={jest.fn()}
      />,
    );

    fireEvent.click(screen.getByText('common.wikiRevisionNumber'));

    const frame = await screen.findByTitle('Report');

    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('sandbox')).toBe(
      'allow-scripts allow-popups allow-popups-to-escape-sandbox',
    );
    expect(screen.queryByTestId('markdown')).toBeNull();
  });
});
