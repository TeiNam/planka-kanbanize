/*!
 * WikiToc 단위 테스트: 감싼 Markdown 본문의 제목(h1~h3)으로 목차를 만들고 누르면 그 제목으로 스크롤한다
 */

/* eslint-disable react/no-danger, react/prop-types */

import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import WikiToc from '../../components/wiki/WikiToc';

jest.mock('react-i18next', () => ({
  useTranslation: () => [(key) => key],
}));

// 실제 화면처럼 본문을 처음 마운트할 때 바로 그린다(미리 채운 ref 를 넘기지 않는다)
function Body({ html }) {
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

describe('WikiToc', () => {
  it('처음 마운트할 때 제목 목록을 단계별로 보여 주고 누르면 그 제목으로 스크롤한다', () => {
    const scrollIntoView = jest.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoView;

    render(
      <WikiToc body="b1">
        <Body html="<h1>개요</h1><p>x</p><h2>API 규칙</h2><h3>세부</h3>" />
      </WikiToc>,
    );

    expect(screen.getByText('common.wikiToc')).toBeTruthy();
    const item = screen.getByRole('button', { name: 'API 규칙' });
    expect(item.getAttribute('data-level')).toBe('2');

    fireEvent.click(item);

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('제목이 둘보다 적으면 목차 없이 본문만 그린다', () => {
    render(
      <WikiToc body="b1">
        <Body html="<h2>하나뿐</h2><p>x</p>" />
      </WikiToc>,
    );

    expect(screen.queryByText('common.wikiToc')).toBeNull();
    expect(screen.getByText('하나뿐')).toBeTruthy();
  });

  it('본문이 바뀌면 목차를 다시 읽는다', () => {
    const { rerender } = render(
      <WikiToc body="v1">
        <Body html="<h2>가</h2><h2>나</h2>" />
      </WikiToc>,
    );

    rerender(
      <WikiToc body="v2">
        <Body html="<h2>가</h2><h2>나</h2><h2>다</h2>" />
      </WikiToc>,
    );

    expect(screen.getByRole('button', { name: '다' })).toBeTruthy();
  });

  describe('지금 읽는 제목 강조', () => {
    let observerCallback;
    const originalObserver = window.IntersectionObserver;

    beforeEach(() => {
      window.HTMLElement.prototype.scrollIntoView = jest.fn();
      window.IntersectionObserver = jest.fn((callback) => {
        observerCallback = callback;
        return { observe: jest.fn(), disconnect: jest.fn() };
      });
    });

    afterEach(() => {
      window.IntersectionObserver = originalObserver;
    });

    const current = () =>
      screen.getAllByRole('button').filter((button) => button.getAttribute('aria-current'));

    it('화면 위쪽에 들어온 첫 제목을 강조하고, 아무 제목도 없으면 앞의 강조를 유지한다', () => {
      render(
        <WikiToc body="b1">
          <Body html="<h2>가</h2><p>x</p><h2>나</h2><h2>다</h2>" />
        </WikiToc>,
      );
      const [first, second, third] = document.querySelectorAll('h2');

      act(() => {
        observerCallback([
          { target: second, isIntersecting: true },
          { target: third, isIntersecting: true },
        ]);
      });
      expect(current().map((button) => button.textContent)).toEqual(['나']);

      act(() => {
        observerCallback([
          { target: second, isIntersecting: false },
          { target: third, isIntersecting: false },
          { target: first, isIntersecting: false },
        ]);
      });
      expect(current().map((button) => button.textContent)).toEqual(['나']);
    });

    it('위로 스크롤해 띠 안에 제목이 없으면 화면 위로 지나간 마지막 제목을 강조한다', () => {
      render(
        <WikiToc body="b1">
          <Body html="<h2>가</h2><p>x</p><h2>나</h2><h2>다</h2>" />
        </WikiToc>,
      );
      const [first, second, third] = document.querySelectorAll('h2');
      const placeAt = (element, top) => {
        // eslint-disable-next-line no-param-reassign
        element.getBoundingClientRect = () => ({ top });
      };

      act(() => {
        observerCallback([{ target: third, isIntersecting: true }]);
      });
      expect(current().map((button) => button.textContent)).toEqual(['다']);

      // 긴 '가' 절 본문을 읽는 중: '가' 는 화면 위로 지나갔고 '나'·'다' 는 띠 아래로 내려갔다
      placeAt(first, -400);
      placeAt(second, 600);
      placeAt(third, 900);
      act(() => {
        observerCallback([{ target: third, isIntersecting: false }]);
      });
      expect(current().map((button) => button.textContent)).toEqual(['가']);
    });

    it('화면이 아니라 본문을 감싼 스크롤 영역을 기준으로 읽는 위치를 잰다', () => {
      render(
        <div data-testid="scroller" style={{ overflowY: 'auto' }}>
          <WikiToc body="b1">
            <Body html="<h2>가</h2><h2>나</h2>" />
          </WikiToc>
        </div>,
      );

      expect(window.IntersectionObserver.mock.calls[0][1].root).toBe(
        screen.getByTestId('scroller'),
      );
    });

    it('목차를 누르면 그 제목을 바로 강조한다', () => {
      render(
        <WikiToc body="b1">
          <Body html="<h2>가</h2><h2>나</h2>" />
        </WikiToc>,
      );

      fireEvent.click(screen.getByRole('button', { name: '나' }));

      expect(current().map((button) => button.textContent)).toEqual(['나']);
    });
  });
});
