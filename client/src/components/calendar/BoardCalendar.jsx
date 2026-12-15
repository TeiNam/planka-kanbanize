/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import { useSelector } from 'react-redux';

import selectors from '../../selectors';
import { getProjectTimeRange } from '../../utils/calendar-week';
import CalendarContent from './CalendarContent';

// 보드 화면의 캘린더 보기: 그 보드의 마감일과 프로젝트 일정을 보여 준다.
// 일정 만들기는 일정 API 가 허용할 때(프로젝트 관리자이거나 보드 멤버십이 있을 때)만 된다.
const BoardCalendar = React.memo(() => {
  const calendarEvents = useSelector(selectors.selectCalendarEventsForCurrentProject);
  const dueDateCards = useSelector(selectors.selectDueDateCardsForCurrentBoard);
  const canCreateEvent = useSelector(selectors.selectCanManageCalendarEventsInCurrentProject);
  const project = useSelector(selectors.selectCurrentProject);

  return (
    <CalendarContent
      calendarEvents={calendarEvents}
      dueDateCards={dueDateCards}
      canCreateEvent={canCreateEvent}
      timeRange={getProjectTimeRange(project)}
    />
  );
});

export default BoardCalendar;
