/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';

import { usePopup } from '../../lib/popup';
import { MIN_BLOCK_MINUTES, minutesToPx } from '../../utils/calendar-week';
import CalendarEventItem from './CalendarEventItem';
import CalendarEventPopup from './CalendarEventPopup';

import styles from './CalendarWeekGrid.module.scss';

const MINUTES_PER_HOUR = 60;

// 주간 시간 칸 위의 시간 일정 블록. 그날 보이는 부분(segment)을 시작 분 위치·길이 높이로 놓고,
// 겹침 묶음 안의 열(layout)만큼 가로로 나눈다. 수정할 수 있으면 월간과 같은 수정 팝업을 연다.
const CalendarTimedBlock = React.memo(({ event, segment, layout, startHour, language }) => {
  const EventPopup = usePopup(CalendarEventPopup);

  const duration = Math.max(segment.endMinute - segment.startMinute, MIN_BLOCK_MINUTES);

  const style = {
    top: `${minutesToPx(segment.startMinute - startHour * MINUTES_PER_HOUR)}px`,
    height: `${minutesToPx(duration)}px`,
    left: `${(layout.column / layout.columnCount) * 100}%`,
    width: `${100 / layout.columnCount}%`,
  };

  return (
    <div data-testid="timed-block" className={styles.block} style={style}>
      {event.isEditable ? (
        <EventPopup event={event}>
          <CalendarEventItem event={event} language={language} />
        </EventPopup>
      ) : (
        <CalendarEventItem event={event} language={language} />
      )}
    </div>
  );
});

CalendarTimedBlock.propTypes = {
  /* eslint-disable-next-line react/forbid-prop-types */
  event: PropTypes.object.isRequired,
  segment: PropTypes.shape({
    startMinute: PropTypes.number.isRequired,
    endMinute: PropTypes.number.isRequired,
  }).isRequired,
  layout: PropTypes.shape({
    column: PropTypes.number.isRequired,
    columnCount: PropTypes.number.isRequired,
  }).isRequired,
  startHour: PropTypes.number.isRequired,
  language: PropTypes.string.isRequired,
};

export default CalendarTimedBlock;
