/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo } from 'react';
import PropTypes from 'prop-types';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Menu } from 'semantic-ui-react';
import { Popup } from '../../lib/custom-ui';

import entryActions from '../../entry-actions';
import { flattenTree } from './wiki-utils';

import styles from './WikiPageView.module.scss';

const INDENT_PX = 14;

// 상위 문서 옮기기: 자기 자신과 그 하위는 고를 수 없다(서버도 순환을 422 로 막는다)
const WikiMoveStep = React.memo(({ page, tree, onBack, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();

  const options = useMemo(
    () => flattenTree([...tree.active, ...tree.archived], page.id),
    [tree, page.id],
  );

  const handleSelect = useCallback(
    (parentId) => {
      if (parentId !== page.parentId) {
        // 옮기기는 판을 만들지 않으므로 baseVersion 을 싣지 않는다
        dispatch(entryActions.updateWikiPage(page.id, { parentId }));
      }

      onClose();
    },
    [page.id, page.parentId, dispatch, onClose],
  );

  return (
    <>
      <Popup.Header onBack={onBack}>
        {t('common.wikiMovePage', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        <Menu secondary vertical fluid className={styles.menu}>
          <Menu.Item active={!page.parentId} onClick={() => handleSelect(null)}>
            {t('common.wikiTopLevel')}
          </Menu.Item>
          {options.map(({ page: option, depth }) => (
            <Menu.Item
              key={option.id}
              active={option.id === page.parentId}
              style={{ paddingLeft: INDENT_PX * (depth + 1) }}
              onClick={() => handleSelect(option.id)}
            >
              {option.title}
            </Menu.Item>
          ))}
        </Menu>
      </Popup.Content>
    </>
  );
});

WikiMoveStep.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  tree: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onBack: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default WikiMoveStep;
