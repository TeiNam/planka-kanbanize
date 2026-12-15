/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useDispatch } from 'react-redux';

import entryActions from '../../entry-actions';
import { usePopup } from '../../lib/popup';
import { MIN_BLOCK_MINUTES, minutesToPx } from '../../utils/calendar-week';
import CalendarEventItem from './CalendarEventItem';
import CalendarEventPopup from './CalendarEventPopup';
import useTimedEventDrag from './useTimedEventDrag';

import styles from './CalendarWeekGrid.module.scss';

const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60 * 1000;
const TIME_RANGE_SEPARATOR = '–';

const getMinuteOfDay = (value) => {
  const date = new Date(value);

  return date.getHours() * MINUTES_PER_HOUR + date.getMinutes();
};

// 주간 시간 칸 위의 시간 일정 블록. 그날 보이는 부분(segment)을 시작 분 위치·길이 높이로 놓고,
// 겹침 묶음 안의 열(layout)만큼 가로로 나눈다. 수정할 수 있으면 월간과 같은 수정 팝업을 연다.
// 수정할 수 있고 범위·자정에 잘리지 않은 일정은 끌어 옮기거나 아래 손잡이로 늘일 수 있다 —
// 잘린 부분을 옮기면 안 보이는 부분이 어긋나므로 잘린 일정은 수정 팝업으로만 바꾼다.
const CalendarTimedBlock = React.memo(
  ({ event, segment, layout, dayIndex, timeRange, language }) => {
    const dispatch = useDispatch();
    const EventPopup = usePopup(CalendarEventPopup);

    const isDraggable = !!event.isEditable && !segment.isClipped;

    const handleDrop = useCallback(
      (data) => {
        dispatch(entryActions.updateCalendarEvent(event.id, data));
      },
      [event.id, dispatch],
    );

    const { preview, handlers } = useTimedEventDrag({
      event,
      isDraggable,
      dayIndex,
      timeRange,
      onDrop: handleDrop,
    });

    const timeFormatter = useMemo(
      () => new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }),
      [language],
    );

    // 끄는 동안에는 미리보기 시각 위치에 그린다(옆 날짜로는 열 폭만큼 밀어서)
    const startMinute = preview ? getMinuteOfDay(preview.startAt) : segment.startMinute;
    const endMinute = preview
      ? startMinute +
        (new Date(preview.endAt).getTime() - new Date(preview.startAt).getTime()) / MS_PER_MINUTE
      : segment.endMinute;

    const style = {
      top: `${minutesToPx(startMinute - timeRange.startHour * MINUTES_PER_HOUR)}px`,
      height: `${minutesToPx(Math.max(endMinute - startMinute, MIN_BLOCK_MINUTES))}px`,
      left: `${(layout.column / layout.columnCount) * 100}%`,
      width: `${100 / layout.columnCount}%`,
      ...(preview && { transform: `translateX(${preview.offsetX}px)` }),
    };

    const item = <CalendarEventItem event={event} language={language} />;

    return (
      <div
        data-testid="timed-block"
        className={classNames(
          styles.block,
          isDraggable && styles.blockDraggable,
          preview && styles.blockDragging,
        )}
        style={style}
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...(isDraggable && handlers)}
      >
        {event.isEditable ? <EventPopup event={event}>{item}</EventPopup> : item}

        {preview && (
          <span data-testid="drag-preview-time" className={styles.dragTime}>
            {`${timeFormatter.format(new Date(preview.startAt))}${TIME_RANGE_SEPARATOR}${timeFormatter.format(new Date(preview.endAt))}`}
          </span>
        )}

        {isDraggable && (
          <div data-resize-handle aria-hidden="true" className={styles.resizeHandle} />
        )}
      </div>
    );
  },
);

CalendarTimedBlock.propTypes = {
  /* eslint-disable-next-line react/forbid-prop-types */
  event: PropTypes.object.isRequired,
  segment: PropTypes.shape({
    startMinute: PropTypes.number.isRequired,
    endMinute: PropTypes.number.isRequired,
    isClipped: PropTypes.bool,
  }).isRequired,
  layout: PropTypes.shape({
    column: PropTypes.number.isRequired,
    columnCount: PropTypes.number.isRequired,
  }).isRequired,
  dayIndex: PropTypes.number.isRequired,
  timeRange: PropTypes.shape({
    startHour: PropTypes.number.isRequired,
    endHour: PropTypes.number.isRequired,
  }).isRequired,
  language: PropTypes.string.isRequired,
};

export default CalendarTimedBlock;
