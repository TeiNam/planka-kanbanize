/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Icon } from 'semantic-ui-react';
import { usePopup } from '../../../../lib/popup';

import selectors from '../../../../selectors';
import entryActions from '../../../../entry-actions';
import { BoardContexts, BoardViews } from '../../../../constants/Enums';
import { BoardViewIcons } from '../../../../constants/Icons';
import ActionsStep from './ActionsStep';

import styles from './RightSide.module.scss';

// 캘린더도 다른 보기 방식과 같은 전환 묶음에 둔다 (보관함/휴지통 맥락에서는 그리드·목록만)
const BOARD_CONTEXT_VIEWS = [
  BoardViews.KANBAN,
  BoardViews.GRID,
  BoardViews.LIST,
  BoardViews.CALENDAR,
  BoardViews.METRICS,
];
const ARCHIVE_CONTEXT_VIEWS = [BoardViews.GRID, BoardViews.LIST];

const RightSide = React.memo(() => {
  const board = useSelector(selectors.selectCurrentBoard);

  const [t] = useTranslation();
  const dispatch = useDispatch();

  const handleSelectViewClick = useCallback(
    ({ currentTarget: { value: view } }) => {
      dispatch(entryActions.updateViewInCurrentBoard(view));
    },
    [dispatch],
  );

  const ActionsPopup = usePopup(ActionsStep);

  const views = board.context === BoardContexts.BOARD ? BOARD_CONTEXT_VIEWS : ARCHIVE_CONTEXT_VIEWS;

  return (
    <>
      <div className={styles.action}>
        <div className={styles.buttonGroup}>
          {views.map((view) => {
            const isActive = view === board.view;
            const label = t(`common.${view}`);

            return (
              <button
                key={view}
                type="button"
                value={view}
                disabled={isActive}
                aria-pressed={isActive}
                aria-label={label}
                title={label}
                className={styles.button}
                onClick={handleSelectViewClick}
              >
                <Icon fitted name={BoardViewIcons[view]} />
              </button>
            );
          })}
        </div>
      </div>
      <div className={styles.action}>
        <ActionsPopup>
          <button
            type="button"
            aria-label={t('common.boardActions_title')}
            title={t('common.boardActions_title')}
            className={styles.button}
          >
            <Icon fitted name="ellipsis vertical" />
          </button>
        </ActionsPopup>
      </div>
    </>
  );
});

export default RightSide;
