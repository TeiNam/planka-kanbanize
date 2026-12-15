/*!
 * WikiAttachments 단위 테스트: URL 을 깨뜨리는 글자(# ? %)가 든 파일 이름은 올리기 전에 막는다
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import WikiAttachments from '../../components/wiki/WikiAttachments';

const mockDispatch = jest.fn();

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: () => [],
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../lib/popup', () => ({
  usePopup:
    () =>
    ({ children }) =>
      children,
}));

jest.mock('../../selectors', () => ({
  __esModule: true,
  default: { makeSelectAttachmentsByWikiPageId: () => () => [] },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    createWikiPageAttachment: (pageId, data) => ({ type: 'CREATE', payload: { pageId, data } }),
  },
}));

const pick = (...names) => {
  const input = screen.getByLabelText('common.wikiAddAttachment');
  fireEvent.change(input, { target: { files: names.map((name) => new File(['x'], name)) } });
};

describe('WikiAttachments', () => {
  beforeEach(() => mockDispatch.mockClear());

  it('금지 글자가 든 파일은 올리지 않고 안내를 보이며, 나머지 파일은 올린다', () => {
    render(<WikiAttachments pageId="w1" canEdit />);

    pick('#1-회의록.pdf', '정상 파일.pdf');

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(mockDispatch.mock.calls[0][0].payload.data.name).toBe('정상 파일.pdf');
    expect(screen.getByText('common.wikiFileNameInvalid')).toBeTruthy();
  });

  it('정상 파일만 고르면 안내가 없다', () => {
    render(<WikiAttachments pageId="w1" canEdit />);

    pick('report.pdf');

    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('common.wikiFileNameInvalid')).toBeNull();
  });
});
