/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Icon } from 'semantic-ui-react';

import { collectHeadings } from './wiki-utils';

import styles from './WikiToc.module.scss';

// 제목이 이보다 적으면 목차가 오히려 군더더기다
const MIN_HEADINGS = 2;

// 스크롤 영역 위쪽 이 비율 안에 들어온 첫 제목을 "지금 읽는 곳"으로 본다
const READING_BAND_MARGIN = '0px 0px -60% 0px';

// 위키 본문은 창이 아니라 안쪽 영역이 스크롤된다. 창을 기준으로 재면 띠가 위쪽 헤더 밑에 묻힌다
const findScrollParent = (element) => {
  for (let node = element && element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node);

    if (overflowY === 'auto' || overflowY === 'scroll') {
      return node;
    }
  }

  return null;
};

// 움직임 줄이기 설정이면 부드러운 스크롤 대신 바로 옮긴다
const getScrollBehavior = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'auto'
    : 'smooth';

// 감싼 본문(children)이 렌더한 h1~h3 로 목차를 만든다. body 가 바뀌면 다시 읽는다.
// 본문 div 를 이 컴포넌트가 직접 그려야 레이아웃 이펙트가 ref 연결 뒤에 돈다(형제에게 ref 를 넘기면 첫 마운트에 null).
// 넓은 화면에서는 목차가 오른쪽에 붙어 스크롤해도 남는다(container query, WikiToc.module.scss)
const WikiToc = React.memo(({ body, children }) => {
  const [t] = useTranslation();
  const containerRef = useRef(null);
  const [headings, setHeadings] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const hasToc = headings.length >= MIN_HEADINGS;

  useLayoutEffect(() => {
    setHeadings(collectHeadings(containerRef.current));
    setActiveIndex(-1);
  }, [body]);

  useEffect(() => {
    if (!hasToc || !window.IntersectionObserver) {
      return undefined;
    }

    const visibility = new Map();
    const observer = new window.IntersectionObserver(
      (entries) => {
        entries.forEach(({ target, isIntersecting }) => visibility.set(target, isIntersecting));
        const firstVisibleIndex = headings.findIndex(({ element }) => visibility.get(element));

        if (firstVisibleIndex !== -1) {
          setActiveIndex(firstVisibleIndex);
          return;
        }

        // 띠 안에 제목이 없으면 긴 절을 읽는 중이다. 영역 위로 지나간 마지막 제목의 절이다
        // (위로 스크롤할 때 앞 강조를 그대로 두면 아래 절이 남는다). 그런 제목도 없으면 앞 강조를 둔다
        const { rootBounds } = entries[0];
        const rootTop = rootBounds ? rootBounds.top : 0;
        const passedIndex = headings.reduce(
          (found, { element }, index) =>
            element.getBoundingClientRect().top < rootTop ? index : found,
          -1,
        );

        if (passedIndex !== -1) {
          setActiveIndex(passedIndex);
        }
      },
      { root: findScrollParent(containerRef.current), rootMargin: READING_BAND_MARGIN },
    );

    headings.forEach(({ element }) => observer.observe(element));
    return () => observer.disconnect();
  }, [headings, hasToc]);

  const handleItemClick = useCallback(
    (index) => {
      setActiveIndex(index);
      headings[index].element.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
    },
    [headings],
  );

  return (
    <div className={classNames(styles.layout, hasToc && styles.layoutWithToc)}>
      {hasToc && (
        <nav className={styles.wrapper} aria-label={t('common.wikiToc')}>
          <div className={styles.heading}>
            <Icon name="list ul" />
            {t('common.wikiToc')}
          </div>
          <ul className={styles.list}>
            {headings.map(({ level, text }, index) => (
              // eslint-disable-next-line react/no-array-index-key
              <li key={index}>
                <button
                  type="button"
                  data-level={level}
                  aria-current={index === activeIndex ? 'location' : undefined}
                  className={classNames(styles.item, index === activeIndex && styles.itemActive)}
                  style={{ paddingLeft: `${8 + (level - 1) * 12}px` }}
                  onClick={() => handleItemClick(index)}
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div ref={containerRef} className={styles.body}>
        {children}
      </div>
    </div>
  );
});

WikiToc.propTypes = {
  body: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

export default WikiToc;
