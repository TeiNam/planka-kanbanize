/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Dropdown } from 'semantic-ui-react';

import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import Paths from '../../constants/Paths';
import {
  filterDueCardsInScope,
  loadProjectSelection,
  resolveSelectedProjectIds,
  saveProjectSelection,
} from '../../utils/calendar-scope';
import { getProjectTimeRange, mergeTimeRanges } from '../../utils/calendar-week';
import CalendarContent from './CalendarContent';

import styles from './GlobalCalendar.module.scss';

// 전체 캘린더: 고른 프로젝트들의 마감일·일정을 프로젝트 색 표식과 이름으로 한 달력에 모은다.
// 선택은 프로젝트마다 켬/끔만 브라우저에 기억하고, 기억이 없는 프로젝트는 숨김이 아니면 켜진다.
// 어느 프로젝트에 둘지 고를 수 없으므로 일정 만들기는 하지 않는다(수정·삭제는 된다).
const GlobalCalendar = React.memo(() => {
  const currentUserId = useSelector(selectors.selectCurrentUserId);
  const projects = useSelector(selectors.selectCalendarProjectsForCurrentUser);
  const dueCards = useSelector(selectors.selectCalendarDueCards);
  const { error } = useSelector(selectors.selectCalendarFetchState);

  const [t] = useTranslation();
  const dispatch = useDispatch();

  const [selection, setSelection] = useState(() => loadProjectSelection(currentUserId));

  // 목록이 다시 계산돼도 고른 것이 같으면 같은 배열을 쓴다(일정 선택자·받기가 다시 돌지 않게).
  const selectedIdsKey = resolveSelectedProjectIds(projects, selection).join(',');
  const selectedProjectIds = useMemo(
    () => (selectedIdsKey ? selectedIdsKey.split(',') : []),
    [selectedIdsKey],
  );

  const selectCalendarEventsByProjectIds = useMemo(
    () => selectors.makeSelectCalendarEventsByProjectIds(),
    [],
  );

  const projectEvents = useSelector((state) =>
    selectCalendarEventsByProjectIds(state, selectedProjectIds),
  );

  const projectById = useMemo(
    () => Object.fromEntries(projects.map((project) => [project.id, project])),
    [projects],
  );

  const calendarEvents = useMemo(
    () =>
      projectEvents.map((calendarEvent) => ({
        ...calendarEvent,
        markerColor: projectById[calendarEvent.projectId].color,
        contextLabel: projectById[calendarEvent.projectId].name,
      })),
    [projectEvents, projectById],
  );

  // 함께 쓰는 ui.calendar 에 앞 화면 결과가 남아 있을 수 있고, 101개 이상 고르면 전부를 받으므로 고른 프로젝트로 거른다.
  const dueDateCards = useMemo(
    () =>
      filterDueCardsInScope(dueCards, { projectIds: selectedProjectIds }).map((card) => ({
        ...card,
        markerColor: projectById[card.projectId].color,
        contextLabel: `${projectById[card.projectId].name} / ${card.boardName}`,
      })),
    [dueCards, selectedProjectIds, projectById],
  );

  // 고른 프로젝트들의 표시 시간 범위를 합친다(가장 이른 시작~가장 늦은 끝)
  const timeRange = useMemo(
    () => mergeTimeRanges(selectedProjectIds.map((id) => getProjectTimeRange(projectById[id]))),
    [selectedProjectIds, projectById],
  );

  const options = useMemo(
    () =>
      projects.map(({ id, name, color }) => ({
        key: id,
        value: id,
        text: name,
        content: (
          <span className={styles.option}>
            <span className={styles.swatch} style={{ backgroundColor: color }} />
            {name}
          </span>
        ),
      })),
    [projects],
  );

  const renderLabel = useCallback(
    ({ value, text }) => ({
      content: (
        <>
          <span className={styles.swatch} style={{ backgroundColor: projectById[value].color }} />
          {text}
        </>
      ),
      className: styles.label,
    }),
    [projectById],
  );

  // 바뀐 프로젝트만 기억에 적는다. 손대지 않은 프로젝트는 기억이 없는 채로 남아 기본 규칙(숨김 아니면 켬)을 따른다.
  const handleSelectionChange = useCallback(
    (_, { value: nextIds }) => {
      const changedEntries = projects
        .filter(({ id }) => selectedProjectIds.includes(id) !== nextIds.includes(id))
        .map(({ id }) => [id, nextIds.includes(id)]);

      const nextSelection = { ...selection, ...Object.fromEntries(changedEntries) };

      setSelection(nextSelection);
      saveProjectSelection(currentUserId, nextSelection);
    },
    [projects, selectedProjectIds, selection, currentUserId],
  );

  const handleVisibleRangeChange = useCallback(
    ({ startDate, endDate }) => {
      if (selectedProjectIds.length === 0) {
        return;
      }

      dispatch(entryActions.fetchCalendar({ projectIds: selectedProjectIds, startDate, endDate }));
    },
    [dispatch, selectedProjectIds],
  );

  return (
    <CalendarContent
      calendarEvents={calendarEvents}
      dueDateCards={dueDateCards}
      canCreateEvent={false}
      warning={error ? t('common.calendarInformationUnavailable') : undefined}
      title={t('common.globalCalendar')}
      summary={t('common.calendarProjectCount', { count: selectedProjectIds.length })}
      closePath={Paths.ROOT}
      timeRange={timeRange}
      onVisibleRangeChange={handleVisibleRangeChange}
    >
      <div className={styles.picker}>
        <Dropdown
          fluid
          multiple
          search
          selection
          disabled={projects.length === 0}
          options={options}
          value={selectedProjectIds}
          placeholder={
            projects.length === 0 ? t('common.noProjects') : t('common.selectProjectsToShow')
          }
          renderLabel={renderLabel}
          aria-label={t('common.selectProjectsToShow')}
          onChange={handleSelectionChange}
        />
      </div>
    </CalendarContent>
  );
});

export default GlobalCalendar;
