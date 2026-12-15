/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Icon } from 'semantic-ui-react';

import { collectHeadings } from './wiki-utils';

import styles from './WikiToc.module.scss';

// 제목이 이보다 적으면 목차가 오히려 군더더기다
const MIN_HEADINGS = 2;

// 감싼 본문(children)이 렌더한 h1~h3 로 목차를 만든다. body 가 바뀌면 다시 읽는다.
// 본문 div 를 이 컴포넌트가 직접 그려야 레이아웃 이펙트가 ref 연결 뒤에 돈다(형제에게 ref 를 넘기면 첫 마운트에 null)
const WikiToc = React.memo(({ body, children }) => {
  const [t] = useTranslation();
  const containerRef = useRef(null);
  const [headings, setHeadings] = useState([]);

  useLayoutEffect(() => {
    setHeadings(collectHeadings(containerRef.current));
  }, [body]);

  return (
    <>
      {headings.length >= MIN_HEADINGS && (
        <nav className={styles.wrapper} aria-label={t('common.wikiToc')}>
          <div className={styles.heading}>
            <Icon name="list ul" />
            {t('common.wikiToc')}
          </div>
          <ul className={styles.list}>
            {headings.map(({ element, level, text }, index) => (
              // eslint-disable-next-line react/no-array-index-key
              <li key={index}>
                <button
                  type="button"
                  data-level={level}
                  className={styles.item}
                  style={{ paddingLeft: `${(level - 1) * 16}px` }}
                  onClick={() => element.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div ref={containerRef}>{children}</div>
    </>
  );
});

WikiToc.propTypes = {
  body: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

export default WikiToc;
