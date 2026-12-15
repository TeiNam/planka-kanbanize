/*!
 * WikiToc 단위 테스트: Markdown 본문의 제목(h1~h3)으로 목차를 만들고 누르면 그 제목으로 스크롤한다
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import WikiToc from '../../components/wiki/WikiToc';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

const makeContainer = (html) => {
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container);
  return { current: container };
};

describe('WikiToc', () => {
  it('제목 목록을 단계별로 보여 주고 누르면 그 제목으로 스크롤한다', () => {
    const containerRef = makeContainer('<h1>개요</h1><p>x</p><h2>API 규칙</h2><h3>세부</h3>');
    const scrollIntoView = jest.fn();
    containerRef.current.querySelector('h2').scrollIntoView = scrollIntoView;

    render(<WikiToc containerRef={containerRef} body="b1" />);

    expect(screen.getByText('common.wikiToc')).toBeTruthy();
    const item = screen.getByRole('button', { name: 'API 규칙' });
    expect(item.getAttribute('data-level')).toBe('2');

    fireEvent.click(item);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('제목이 둘보다 적으면 목차를 그리지 않는다', () => {
    const containerRef = makeContainer('<h2>하나뿐</h2><p>x</p>');

    const { container } = render(<WikiToc containerRef={containerRef} body="b1" />);

    expect(container.innerHTML).toBe('');
  });

  it('본문이 바뀌면 목차를 다시 읽는다', () => {
    const containerRef = makeContainer('<h2>가</h2><h2>나</h2>');
    const { rerender } = render(<WikiToc containerRef={containerRef} body="v1" />);

    containerRef.current.innerHTML = '<h2>가</h2><h2>나</h2><h2>다</h2>';
    rerender(<WikiToc containerRef={containerRef} body="v2" />);

    expect(screen.getByRole('button', { name: '다' })).toBeTruthy();
  });
});
