/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useLayoutEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Icon } from 'semantic-ui-react';

import { collectHeadings } from './wiki-utils';

import styles from './WikiToc.module.scss';

// 제목이 이보다 적으면 목차가 오히려 군더더기다
const MIN_HEADINGS = 2;

// 렌더된 Markdown 본문(containerRef)의 h1~h3 로 목차를 만든다. body 가 바뀌면 다시 읽는다
const WikiToc = React.memo(({ containerRef, body }) => {
  const [t] = useTranslation();
  const [headings, setHeadings] = useState([]);

  useLayoutEffect(() => {
    setHeadings(containerRef.current ? collectHeadings(containerRef.current) : []);
  }, [containerRef, body]);

  if (headings.length < MIN_HEADINGS) {
    return null;
  }

  return (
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
  );
});

WikiToc.propTypes = {
  containerRef: PropTypes.shape({ current: PropTypes.instanceOf(Element) }).isRequired,
  body: PropTypes.string.isRequired,
};

export default WikiToc;
