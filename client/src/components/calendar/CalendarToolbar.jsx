/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from 'semantic-ui-react';

import styles from './CalendarToolbar.module.scss';

// 캘린더 상단 툴바: 이전/다음/오늘 네비게이션, 현재 월 라벨 (R2.4)
const CalendarToolbar = React.memo(({ year, month, onPrevMonth, onNextMonth, onToday }) => {
  const [t, { language }] = useTranslation();

  // 월(크게)과 연도(작게)를 나눠 뷰어 로컬 로케일로 포매팅 (예: "6월"+"2026년" / "June"+"2026")
  const { monthName, yearName } = useMemo(() => {
    const date = new Date(year, month, 1);
    return {
      monthName: new Intl.DateTimeFormat(language, { month: 'long' }).format(date),
      yearName: new Intl.DateTimeFormat(language, { year: 'numeric' }).format(date),
    };
  }, [year, month, language]);

  return (
    <div className={styles.toolbar}>
      <h2 className={styles.title} aria-live="polite">
        <span className={styles.month}>{monthName}</span>
        <span className={styles.year}>{yearName}</span>
      </h2>

      <div className={styles.controls}>
        <div className={styles.navGroup}>
          <Button
            icon
            type="button"
            className={styles.navButton}
            aria-label={t('action.previous', { defaultValue: 'Previous' })}
            title={t('action.previous', { defaultValue: 'Previous' })}
            onClick={onPrevMonth}
          >
            <Icon fitted name="angle left" />
          </Button>
          <Button type="button" className={styles.todayButton} onClick={onToday}>
            {t('common.today', { defaultValue: 'Today' })}
          </Button>
          <Button
            icon
            type="button"
            className={styles.navButton}
            aria-label={t('action.next', { defaultValue: 'Next' })}
            title={t('action.next', { defaultValue: 'Next' })}
            onClick={onNextMonth}
          >
            <Icon fitted name="angle right" />
          </Button>
        </div>
      </div>
    </div>
  );
});

CalendarToolbar.propTypes = {
  year: PropTypes.number.isRequired,
  month: PropTypes.number.isRequired, // 0-indexed (JS Date 규약)
  onPrevMonth: PropTypes.func.isRequired,
  onNextMonth: PropTypes.func.isRequired,
  onToday: PropTypes.func.isRequired,
};

export default CalendarToolbar;
