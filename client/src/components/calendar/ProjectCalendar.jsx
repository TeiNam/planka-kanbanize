/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
import { filterDueCardsInScope } from '../../utils/calendar-scope';
import { getProjectTimeRange } from '../../utils/calendar-week';
import CalendarContent from './CalendarContent';
import CalendarFilterChips from './CalendarFilterChips';

// 프로젝트 캘린더: 이 프로젝트에서 볼 수 있는 모든 보드의 마감일(보드 색 표식·보드 이름)과
// 프로젝트 일정(표식 없음)을 보여 준다. 보드 필터 칩은 기본으로 모두 켜져 있고 기억하지 않는다.
const ProjectCalendar = React.memo(() => {
  const { projectId } = useSelector(selectors.selectPath);
  const project = useSelector(selectors.selectCurrentProject);
  const boards = useSelector(selectors.selectCalendarBoardsForCurrentProject);
  const calendarEvents = useSelector(selectors.selectCalendarEventsForCurrentProject);
  const dueCards = useSelector(selectors.selectCalendarDueCards);
  const { error } = useSelector(selectors.selectCalendarFetchState);
  const canCreateEvent = useSelector(selectors.selectCanManageCalendarEventsInCurrentProject);

  const [t] = useTranslation();
  const dispatch = useDispatch();

  // 끈 보드만 들고 있어, 나중에 생긴 보드는 켜진 채로 들어온다.
  const [hiddenBoardIds, setHiddenBoardIds] = useState([]);

  const activeBoardIds = useMemo(
    () => boards.map(({ id }) => id).filter((id) => !hiddenBoardIds.includes(id)),
    [boards, hiddenBoardIds],
  );

  // 함께 쓰는 ui.calendar 에 앞 화면(다른 프로젝트·전체 캘린더) 결과가 남아 있을 수 있어 이 프로젝트의 켠 보드로 거른다.
  const dueDateCards = useMemo(() => {
    const boardById = Object.fromEntries(boards.map((board) => [board.id, board]));

    return filterDueCardsInScope(dueCards, {
      projectIds: [projectId],
      boardIds: activeBoardIds,
    }).map((card) => ({
      ...card,
      markerColor: boardById[card.boardId].color,
      contextLabel: boardById[card.boardId].name,
    }));
  }, [boards, dueCards, projectId, activeBoardIds]);

  const handleBoardToggle = useCallback((boardId) => {
    setHiddenBoardIds((prev) =>
      prev.includes(boardId) ? prev.filter((id) => id !== boardId) : [...prev, boardId],
    );
  }, []);

  const handleVisibleRangeChange = useCallback(
    ({ startDate, endDate }) => {
      dispatch(entryActions.fetchCalendar({ projectIds: [projectId], startDate, endDate }));
    },
    [dispatch, projectId],
  );

  // 닫기의 대체 이동: 돌아갈 앱 화면이 없으면 이 프로젝트의 첫 보드(없으면 프로젝트 화면)로 간다.
  const closePath =
    boards.length > 0
      ? Paths.BOARDS.replace(':id', boards[0].id)
      : Paths.PROJECTS.replace(':id', projectId);

  return (
    <CalendarContent
      calendarEvents={calendarEvents}
      dueDateCards={dueDateCards}
      canCreateEvent={canCreateEvent}
      warning={error ? t('common.calendarInformationUnavailable') : undefined}
      title={
        project
          ? t('common.projectCalendarTitle', { project: project.name })
          : t('common.projectCalendar')
      }
      summary={t('common.calendarBoardCount', { count: boards.length })}
      closePath={closePath}
      timeRange={getProjectTimeRange(project)}
      onVisibleRangeChange={handleVisibleRangeChange}
    >
      <CalendarFilterChips items={boards} activeIds={activeBoardIds} onToggle={handleBoardToggle} />
    </CalendarContent>
  );
});

export default ProjectCalendar;
