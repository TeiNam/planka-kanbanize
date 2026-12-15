/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback } from 'react';
import PropTypes from 'prop-types';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from 'semantic-ui-react';

import { back, push } from '../../lib/redux-router';

import styles from './CalendarScopeHeader.module.scss';

// 어느 캘린더(전체·프로젝트)인지와 그 범위를 밝히는 제목 줄. 닫기는 앱 안에서 들어왔으면 직전 화면으로,
// 주소로 바로 들어왔거나 새로 연 탭이면 closePath 로 간다.
const CalendarScopeHeader = React.memo(({ title, summary, closePath }) => {
  const [t] = useTranslation();
  const dispatch = useDispatch();

  const handleCloseClick = useCallback(() => {
    // history v5 는 앱 안에서 쌓은 위치 번호를 history.state.idx 에 둔다 — 0 이면 이 앱의 첫 화면이다.
    const idx = window.history.state && window.history.state.idx;

    dispatch(idx > 0 ? back() : push(closePath));
  }, [dispatch, closePath]);

  return (
    <div className={styles.wrapper}>
      <h1 className={styles.title}>
        {title}
        {summary && <span className={styles.summary}>{summary}</span>}
      </h1>
      <Button
        type="button"
        className={styles.closeButton}
        aria-label={t('action.closeCalendar')}
        title={t('action.closeCalendar')}
        onClick={handleCloseClick}
      >
        <Icon fitted name="close" />
      </Button>
    </div>
  );
});

CalendarScopeHeader.propTypes = {
  title: PropTypes.string.isRequired,
  summary: PropTypes.string,
  closePath: PropTypes.string.isRequired,
};

CalendarScopeHeader.defaultProps = {
  summary: undefined,
};

export default CalendarScopeHeader;
