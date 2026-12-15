/*!
 * 관리 화면 일반 탭(AdministrationModal/GeneralPane) 단위 테스트
 * 표시 이름을 바꿔 저장하면 앞뒤 공백을 뺀 값(비우면 null)으로 설정 저장을 보내는지 검증
 */

/* eslint-disable react/prop-types */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import entryActions from '../../entry-actions';
import GeneralPane from '../../components/common/AdministrationModal/GeneralPane';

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
  },
}));

jest.mock('../../entry-actions', () => ({
  __esModule: true,
  default: {
    updateConfig: jest.fn((data) => ({ type: 'CONFIG_UPDATE', data })),
  },
}));

// 사내 Input 대신 같은 꼴(onChange(event, { name, value }))의 입력
jest.mock('../../lib/custom-ui', () => {
  function MockInput({ id, value, name, placeholder, maxLength, onChange }) {
    return (
      <input
        id={id}
        name={name}
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={(event) => onChange(event, { name, value: event.target.value })}
      />
    );
  }

  return { Input: MockInput };
});

const renderPane = (instanceName) => {
  mockState = { config: { instanceName } };
  return render(<GeneralPane />);
};

const typeName = (value) => {
  fireEvent.change(screen.getByPlaceholderText('PLANKA'), { target: { value } });
};

describe('관리 화면 GeneralPane', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    entryActions.updateConfig.mockClear();
  });

  it('지금 이름을 입력칸에 보이고 32자로 제한한다', () => {
    renderPane('우리 팀');

    const input = screen.getByPlaceholderText('PLANKA');
    expect(input.value).toBe('우리 팀');
    expect(input.getAttribute('maxLength')).toBe('32');
  });

  it('입력칸은 "표시 이름" 레이블로 찾을 수 있다(스크린리더)', () => {
    renderPane('우리 팀');

    expect(screen.getByLabelText('common.instanceName').value).toBe('우리 팀');
  });

  it('바꾸지 않았으면 저장 버튼이 꺼져 있다', () => {
    renderPane('우리 팀');

    expect(screen.getByRole('button', { name: 'action.save' }).disabled).toBe(true);
  });

  it('바꾼 이름은 앞뒤 공백을 빼고 저장한다', () => {
    renderPane(null);
    typeName('  새 이름  ');
    fireEvent.click(screen.getByRole('button', { name: 'action.save' }));

    expect(entryActions.updateConfig).toHaveBeenCalledWith({ instanceName: '새 이름' });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
  });

  it('비우고 저장하면 이름을 지운다(null)', () => {
    renderPane('우리 팀');
    typeName('   ');
    fireEvent.click(screen.getByRole('button', { name: 'action.save' }));

    expect(entryActions.updateConfig).toHaveBeenCalledWith({ instanceName: null });
  });
});
