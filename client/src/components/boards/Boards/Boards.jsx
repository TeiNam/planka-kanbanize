/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useRef } from 'react';
import classNames from 'classnames';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DragDropContext, Droppable } from 'react-beautiful-dnd';
import { Button, Icon } from 'semantic-ui-react';
import { closePopup, usePopup } from '../../../lib/popup';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';
import DroppableTypes from '../../../constants/DroppableTypes';
import Paths from '../../../constants/Paths';
import Item from './Item';
import AddBoardStep from '../AddBoardStep';

import styles from './Boards.module.scss';
import itemStyles from './Item.module.scss';
import globalStyles from '../../../styles.module.scss';

const Boards = React.memo(() => {
  const boardIds = useSelector(selectors.selectBoardIdsForCurrentProject);
  const { projectId, isCalendarView, isWikiView } = useSelector(selectors.selectPath);

  const [t] = useTranslation();

  const canAdd = useSelector((state) => {
    const isEditModeEnabled = selectors.selectIsEditModeEnabled(state); // TODO: move out?

    if (!isEditModeEnabled) {
      return isEditModeEnabled;
    }

    return selectors.selectIsCurrentUserManagerForCurrentProject(state);
  });

  const dispatch = useDispatch();

  const tabsWrapperRef = useRef(null);

  const handleDragStart = useCallback(() => {
    document.body.classList.add(globalStyles.dragging);
    closePopup();
  }, []);

  const handleDragEnd = useCallback(
    ({ draggableId, source, destination }) => {
      document.body.classList.remove(globalStyles.dragging);

      if (!destination || source.index === destination.index) {
        return;
      }

      dispatch(entryActions.moveBoard(draggableId, destination.index));
    },
    [dispatch],
  );

  const handleWheel = useCallback(({ deltaY }) => {
    tabsWrapperRef.current.scrollBy({
      left: deltaY,
    });
  }, []);

  const AddBoardPopup = usePopup(AddBoardStep);

  return (
    <div className={styles.wrapper} onWheel={handleWheel}>
      <div ref={tabsWrapperRef} className={styles.tabsWrapper}>
        {/* 프로젝트 캘린더 탭: 보드 탭과 같은 모양이지만 끌 수 없고 늘 맨 앞에 있다 */}
        <div className={itemStyles.wrapper}>
          <div className={classNames(itemStyles.tab, isCalendarView && itemStyles.tabActive)}>
            <Link
              to={Paths.PROJECTS_CALENDAR.replace(':id', projectId)}
              className={classNames(itemStyles.link, styles.calendarLink)}
            >
              <span className={itemStyles.name}>
                <Icon name="calendar alternate outline" />
                {t('common.projectCalendar')}
              </span>
            </Link>
          </div>
        </div>
        {/* 위키 탭: 캘린더 탭 옆, 보드가 하나도 없어도 보인다 */}
        <div className={itemStyles.wrapper}>
          <div className={classNames(itemStyles.tab, isWikiView && itemStyles.tabActive)}>
            <Link
              to={Paths.PROJECTS_WIKI.replace(':id', projectId)}
              className={classNames(itemStyles.link, styles.calendarLink)}
            >
              <span className={itemStyles.name}>
                <Icon name="book" />
                {t('common.wiki')}
              </span>
            </Link>
          </div>
        </div>
        <DragDropContext onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <Droppable droppableId="boards" type={DroppableTypes.BOARD} direction="horizontal">
            {({ innerRef, droppableProps, placeholder }) => (
              // eslint-disable-next-line react/jsx-props-no-spreading
              <div {...droppableProps} ref={innerRef} className={styles.tabs}>
                {boardIds.map((boardId, index) => (
                  <Item key={boardId} id={boardId} index={index} />
                ))}
                {placeholder}
                {canAdd && (
                  <AddBoardPopup>
                    <Button icon="plus" className={styles.addButton} />
                  </AddBoardPopup>
                )}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      </div>
    </div>
  );
});

export default Boards;
