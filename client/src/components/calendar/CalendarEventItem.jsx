/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';

import { CalendarEventKinds } from '../../constants/Enums';

import styles from './CalendarItems.module.scss';

// 시각 라벨 구분 기호(en dash) — "HH:mm–HH:mm"
const TIME_RANGE_SEPARATOR = '\u2013';

// 캘린더 셀 내부의 일정 항목.
// - All_Day_Event: 시각 라벨 없이 제목만 표시한다 (R7.2).
// - Time_Based_Event: 시작~종료 시각을 뷰어 로컬 타임존으로 포매팅해 제목과 함께 표시한다 (R7.3/R7.6).
//   로컬 타임존 표시는 브라우저 Date 의 로컬 메서드 기반 Intl.DateTimeFormat 으로 처리하며 UTC 로 표시하지 않는다.
// - 마감일 카드(DueDateItem)와 시각적으로 구분되도록 종류별 modifier 클래스를 부여한다 (R8.2).
// - onClick 이 있을 때만(수정할 수 있는 일정) 버튼으로 그린다. 수정 팝업(usePopup)이 트리거에
//   onClick 을 끼워 넣으므로 DOM 이벤트를 그대로 넘긴다. 없으면 읽기 전용 글자다.
// - markerColor 는 왼쪽 막대 색, contextLabel 은 title·aria-label 앞에 붙는 보드·프로젝트 이름이다.
const CalendarEventItem = React.memo(({ event, language, onClick }) => {
  const { name, eventKind, startAt, endAt, markerColor, contextLabel } = event;

  const label = contextLabel ? `${contextLabel} · ${name}` : name;

  const isTimeBased = eventKind === CalendarEventKinds.TIME_BASED;

  // 로컬 타임존 기준 시:분 포매터 (언어/로케일 종속, R7.6)
  const timeFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(language, {
        hour: '2-digit',
        minute: '2-digit',
      }),
    [language],
  );

  // time-based 일정의 시작~종료 시각 라벨(로컬). all-day 는 라벨 없음(R7.2).
  const timeLabel = useMemo(() => {
    if (!isTimeBased) {
      return null;
    }

    const startDate = startAt ? new Date(startAt) : null;
    const endDate = endAt ? new Date(endAt) : null;

    const isStartValid = startDate && !Number.isNaN(startDate.getTime());
    const isEndValid = endDate && !Number.isNaN(endDate.getTime());

    if (!isStartValid && !isEndValid) {
      return null;
    }

    const startText = isStartValid ? timeFormatter.format(startDate) : '';
    const endText = isEndValid ? timeFormatter.format(endDate) : '';

    if (startText && endText) {
      return `${startText}${TIME_RANGE_SEPARATOR}${endText}`;
    }

    return startText || endText;
  }, [isTimeBased, startAt, endAt, timeFormatter]);

  // aria-label 은 내용을 덮어쓰므로 보이는 글자(시각·이름)를 모두 담는다(WCAG 2.5.3 Label in Name)
  const accessibleName = [contextLabel, timeLabel, name].filter(Boolean).join(' · ');

  // 접근성: role="button" 이므로 Enter/Space 로도 수정 팝업을 연다. 칸의 Enter(만들기)로 번지지 않게 막는다.
  const handleKeyDown = useCallback(
    (domEvent) => {
      if (domEvent.key === 'Enter' || domEvent.key === ' ') {
        domEvent.preventDefault();
        domEvent.stopPropagation();
        onClick(domEvent);
      }
    },
    [onClick],
  );

  const className = classNames(
    styles.eventItem,
    isTimeBased ? styles.eventItemTimeBased : styles.eventItemAllDay,
  );
  const style = markerColor ? { '--marker-color': markerColor } : undefined;

  const content = (
    <>
      {timeLabel && <span className={styles.eventTime}>{timeLabel}</span>}
      <span className={styles.eventName}>{name}</span>
    </>
  );

  if (!onClick) {
    return (
      <div className={className} style={style} title={label}>
        {content}
      </div>
    );
  }

  return (
    <div
      className={className}
      style={style}
      title={label}
      aria-label={accessibleName}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
    >
      {content}
    </div>
  );
});

CalendarEventItem.propTypes = {
  /* eslint-disable-next-line react/forbid-prop-types */
  event: PropTypes.object.isRequired,
  language: PropTypes.string.isRequired,
  onClick: PropTypes.func,
};

CalendarEventItem.defaultProps = {
  onClick: undefined,
};

export default CalendarEventItem;
