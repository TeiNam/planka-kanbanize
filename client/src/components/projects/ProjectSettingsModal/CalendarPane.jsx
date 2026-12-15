/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Dropdown, Tab } from 'semantic-ui-react';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';
import { getProjectTimeRange } from '../../../utils/calendar-week';

import styles from './CalendarPane.module.scss';

const HOURS_PER_DAY = 24;

const formatHour = (hour) => `${String(hour).padStart(2, '0')}:00`;

// 프로젝트 설정 "캘린더" 탭: 주간 보기에 보이는 시작·종료 시각. 시작 < 종료가 되는 값만 고를 수 있다.
const CalendarPane = React.memo(() => {
  const project = useSelector(selectors.selectCurrentProject);

  const dispatch = useDispatch();
  const [t] = useTranslation();

  const { startHour, endHour } = getProjectTimeRange(project);

  const startOptions = useMemo(
    () =>
      Array.from({ length: HOURS_PER_DAY }, (_, hour) => ({
        key: hour,
        value: hour,
        text: formatHour(hour),
        disabled: hour >= endHour,
      })),
    [endHour],
  );

  const endOptions = useMemo(
    () =>
      Array.from({ length: HOURS_PER_DAY }, (_, index) => {
        const hour = index + 1;

        return { key: hour, value: hour, text: formatHour(hour), disabled: hour <= startHour };
      }),
    [startHour],
  );

  const handleChange = useCallback(
    (_, { name: fieldName, value }) => {
      dispatch(entryActions.updateCurrentProject({ [fieldName]: value }));
    },
    [dispatch],
  );

  return (
    <Tab.Pane attached={false} className={styles.wrapper}>
      <div className={styles.field}>
        <div className={styles.label}>{t('common.calendarDayStart')}</div>
        <Dropdown
          fluid
          selection
          name="calendarStartHour"
          options={startOptions}
          value={startHour}
          aria-label={t('common.calendarDayStart')}
          onChange={handleChange}
        />
      </div>
      <div className={styles.field}>
        <div className={styles.label}>{t('common.calendarDayEnd')}</div>
        <Dropdown
          fluid
          selection
          name="calendarEndHour"
          options={endOptions}
          value={endHour}
          aria-label={t('common.calendarDayEnd')}
          onChange={handleChange}
        />
      </div>
    </Tab.Pane>
  );
});

export default CalendarPane;
