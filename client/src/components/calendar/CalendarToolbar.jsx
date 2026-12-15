/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Button, Icon } from 'semantic-ui-react';

import { CalendarViews } from '../../constants/Enums';

import styles from './CalendarToolbar.module.scss';

const UTC_DATE_FORMAT = { timeZone: 'UTC' };

const toUtcDate = (dateKey) => new Date(`${dateKey}T00:00:00.000Z`);

// 캘린더 상단 툴바: 이전/다음/오늘, 월간|주간 전환, 지금 보이는 기간 제목 (R2.4)
// 제목은 크게(월간 "12월", 주간 "12월 13일~19일")와 작게(연도) 둘로 나눠 뷰어 로케일로 쓴다.
const CalendarToolbar = React.memo(
  ({ view, year, month, weekDays, onPrev, onNext, onToday, onViewChange }) => {
    const [t, { language }] = useTranslation();

    const { mainTitle, yearTitle } = useMemo(() => {
      if (view === CalendarViews.WEEK && weekDays) {
        const first = toUtcDate(weekDays[0].date);
        const last = toUtcDate(weekDays[weekDays.length - 1].date);

        return {
          mainTitle: new Intl.DateTimeFormat(language, {
            ...UTC_DATE_FORMAT,
            month: 'long',
            day: 'numeric',
          }).formatRange(first, last),
          // 해를 넘는 주는 Intl 이 범위 안에 두 해를 모두 쓰므로 따로 쓰지 않는다
          yearTitle:
            first.getUTCFullYear() === last.getUTCFullYear()
              ? new Intl.DateTimeFormat(language, { ...UTC_DATE_FORMAT, year: 'numeric' }).format(
                  first,
                )
              : null,
        };
      }

      const date = new Date(year, month, 1);

      return {
        mainTitle: new Intl.DateTimeFormat(language, { month: 'long' }).format(date),
        yearTitle: new Intl.DateTimeFormat(language, { year: 'numeric' }).format(date),
      };
    }, [view, year, month, weekDays, language]);

    return (
      <div className={styles.toolbar}>
        <h2 className={styles.title} aria-live="polite">
          <span className={styles.month}>{mainTitle}</span>
          {yearTitle && <span className={styles.year}>{yearTitle}</span>}
        </h2>

        <div className={styles.controls}>
          <div className={styles.navGroup}>
            {[CalendarViews.MONTH, CalendarViews.WEEK].map((item) => (
              <Button
                key={item}
                toggle
                type="button"
                active={view === item}
                className={classNames(styles.viewButton, view === item && styles.viewButtonActive)}
                onClick={() => onViewChange(item)}
              >
                {t(item === CalendarViews.WEEK ? 'common.weekView' : 'common.monthView')}
              </Button>
            ))}
          </div>

          <div className={styles.navGroup}>
            <Button
              icon
              type="button"
              className={styles.navButton}
              aria-label={t('action.previous', { defaultValue: 'Previous' })}
              title={t('action.previous', { defaultValue: 'Previous' })}
              onClick={onPrev}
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
              onClick={onNext}
            >
              <Icon fitted name="angle right" />
            </Button>
          </div>
        </div>
      </div>
    );
  },
);

CalendarToolbar.propTypes = {
  view: PropTypes.oneOf(Object.values(CalendarViews)).isRequired,
  year: PropTypes.number.isRequired,
  month: PropTypes.number.isRequired, // 0-indexed (JS Date 규약)
  weekDays: PropTypes.arrayOf(PropTypes.shape({ date: PropTypes.string.isRequired })),
  onPrev: PropTypes.func.isRequired,
  onNext: PropTypes.func.isRequired,
  onToday: PropTypes.func.isRequired,
  onViewChange: PropTypes.func.isRequired,
};

CalendarToolbar.defaultProps = {
  weekDays: undefined,
};

export default CalendarToolbar;
