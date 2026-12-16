/*!
 * 리스트 종류 고르기: 이미 백로그가 있으면 백로그 항목을 막고 이유를 보여 준다
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react';

import SelectListTypeStep from '../../components/lists/SelectListTypeStep';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

jest.mock('../../lib/custom-ui', () => ({
  Popup: {
    Header: ({ children }) => <div>{children}</div>, // eslint-disable-line react/prop-types
    Content: ({ children }) => <div>{children}</div>, // eslint-disable-line react/prop-types
  },
}));

const renderStep = (isBacklogDisabled) => {
  const onSelect = jest.fn();
  const utils = render(
    <SelectListTypeStep
      defaultValue="task"
      isBacklogDisabled={isBacklogDisabled}
      onSelect={onSelect}
      onClose={jest.fn()}
    />,
  );
  return { ...utils, onSelect };
};

describe('SelectListTypeStep', () => {
  it('백로그가 막혀 있으면 눌러도 고르지 않고 이유를 보여 준다', () => {
    const { getByText, onSelect } = renderStep(true);

    fireEvent.click(getByText('common.backlog'));

    expect(onSelect).not.toHaveBeenCalled();
    expect(getByText('common.thisBoardAlreadyHasBacklog')).toBeTruthy();
  });

  it('막혀 있지 않으면 백로그를 고를 수 있다', () => {
    const { getByText, onSelect } = renderStep(false);

    fireEvent.click(getByText('common.backlog'));

    expect(onSelect).toHaveBeenCalledWith('backlog');
  });
});
