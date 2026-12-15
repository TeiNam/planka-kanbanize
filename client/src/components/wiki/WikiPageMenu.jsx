/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Icon, Input, Menu, Message } from 'semantic-ui-react';
import { Popup } from '../../lib/custom-ui';

import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import { useSteps } from '../../hooks';
import ConfirmationStep from '../common/ConfirmationStep';
import WikiNewPageStep from './WikiNewPageStep';
import WikiMoveStep from './WikiMoveStep';
import WikiHtmlFileField from './WikiHtmlFileField';
import useWikiPagePermissions from './useWikiPagePermissions';
import { MAX_TITLE_LENGTH, downloadHtmlBody, findTreeNode } from './wiki-utils';

import styles from './WikiPageView.module.scss';

const StepTypes = {
  NEW_PAGE: 'NEW_PAGE',
  MOVE: 'MOVE',
  RENAME: 'RENAME',
  PERMISSION: 'PERMISSION',
  REPLACE_HTML: 'REPLACE_HTML',
  DELETE: 'DELETE',
};

const OthersPermissions = {
  EDIT: 'edit',
  READ: 'read',
};

const ReplaceHtmlStep = React.memo(({ page, onBack, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [file, setFile] = useState(null);
  // 팝업을 연 때의 판. 파일을 고르는 사이 남이 새 판을 올렸으면 모르고 덮어쓰지 않게 이 판을 보낸다
  const [baseVersion] = useState(page.version);
  const isConflict = page.version !== baseVersion;

  const handleSubmit = useCallback(() => {
    if (isConflict) {
      return;
    }

    dispatch(entryActions.replaceWikiPageHtml(page.id, { file, baseVersion }));
    onClose();
  }, [page.id, baseVersion, isConflict, file, dispatch, onClose]);

  return (
    <>
      <Popup.Header onBack={onBack}>
        {t('common.wikiReplaceHtml', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        {isConflict && <Message warning role="alert" content={t('common.wikiEditConflict')} />}
        <WikiHtmlFileField onChange={setFile} />
        <Button
          positive
          disabled={!file || isConflict}
          content={t('action.save')}
          onClick={handleSubmit}
        />
      </Popup.Content>
    </>
  );
});

ReplaceHtmlStep.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onBack: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// 제목 바꾸기: 판을 만드는 변경이라 팝업을 연 때의 판을 보낸다(그사이 새 판이 오면 막는다)
const RenameStep = React.memo(({ page, onBack, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [title, setTitle] = useState(page.title);
  const [baseVersion] = useState(page.version);
  const isConflict = page.version !== baseVersion;
  const trimmedTitle = title.trim();
  const canSave = !isConflict && !!trimmedTitle && trimmedTitle !== page.title;

  const handleSubmit = useCallback(() => {
    if (!canSave) {
      return;
    }

    dispatch(entryActions.updateWikiPage(page.id, { title: trimmedTitle, baseVersion }));
    onClose();
  }, [page.id, trimmedTitle, baseVersion, canSave, dispatch, onClose]);

  return (
    <>
      <Popup.Header onBack={onBack}>
        {t('common.wikiRenamePage', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        {isConflict && <Message warning role="alert" content={t('common.wikiEditConflict')} />}
        <Input
          fluid
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          aria-label={t('common.title')}
          className={styles.field}
          onChange={(_, { value }) => setTitle(value)}
          onKeyDown={(event) => {
            // 한글 IME 는 조합을 끝내는 Enter 도 keydown 으로 보낸다. 그때 저장하면 덜 친 제목이 나간다
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              handleSubmit();
            }
          }}
        />
        <Button positive disabled={!canSave} content={t('action.save')} onClick={handleSubmit} />
      </Popup.Content>
    </>
  );
});

RenameStep.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onBack: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

const WikiPageMenuContent = React.memo(({ page, onRevisionsOpen, onClose }) => {
  const selectWikiTreeByProjectId = useMemo(() => selectors.makeSelectWikiTreeByProjectId(), []);

  const tree = useSelector((state) => selectWikiTreeByProjectId(state, page.projectId));
  const { canEdit, canDelete, canChangePermission } = useWikiPagePermissions(page);

  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [step, openStep, handleBack] = useSteps();

  const isHtml = page.type === 'html';
  const node = findTreeNode([...tree.active, ...tree.archived], page.id);
  const hasChildren = !!node && node.children.length > 0;

  const handleArchiveToggle = useCallback(() => {
    // 아카이브·권한은 판을 만들지 않으므로 baseVersion 없이 보낸다
    dispatch(entryActions.updateWikiPage(page.id, { isArchived: !page.isArchived }));
    onClose();
  }, [page.id, page.isArchived, dispatch, onClose]);

  const handlePermissionSelect = useCallback(
    (othersPermission) => {
      if (othersPermission !== page.othersPermission) {
        dispatch(entryActions.updateWikiPage(page.id, { othersPermission }));
      }

      onClose();
    },
    [page.id, page.othersPermission, dispatch, onClose],
  );

  const handleRevisionsClick = useCallback(() => {
    onRevisionsOpen();
    onClose();
  }, [onRevisionsOpen, onClose]);

  const handleDownloadClick = useCallback(() => {
    downloadHtmlBody(page);
    onClose();
  }, [page, onClose]);

  const handleDeleteConfirm = useCallback(() => {
    dispatch(entryActions.deleteWikiPage(page.id));
  }, [page.id, dispatch]);

  if (step) {
    switch (step.type) {
      case StepTypes.NEW_PAGE:
        return (
          <WikiNewPageStep
            projectId={page.projectId}
            parentId={page.id}
            onBack={handleBack}
            onClose={onClose}
          />
        );
      case StepTypes.MOVE:
        return <WikiMoveStep page={page} tree={tree} onBack={handleBack} onClose={onClose} />;
      case StepTypes.REPLACE_HTML:
        return <ReplaceHtmlStep page={page} onBack={handleBack} onClose={onClose} />;
      case StepTypes.RENAME:
        return <RenameStep page={page} onBack={handleBack} onClose={onClose} />;
      case StepTypes.PERMISSION:
        return (
          <>
            <Popup.Header onBack={handleBack}>
              {t('common.wikiPermission', {
                context: 'title',
              })}
            </Popup.Header>
            <Popup.Content>
              <Menu secondary vertical fluid className={styles.menu}>
                {Object.values(OthersPermissions).map((value) => (
                  <Menu.Item
                    key={value}
                    active={page.othersPermission === value}
                    onClick={() => handlePermissionSelect(value)}
                  >
                    {t(
                      value === OthersPermissions.EDIT
                        ? 'common.wikiEveryoneEdits'
                        : 'common.wikiOthersReadOnly',
                    )}
                  </Menu.Item>
                ))}
              </Menu>
            </Popup.Content>
          </>
        );
      case StepTypes.DELETE:
        // 하위 문서가 있으면 서버가 409 로 막으므로 먼저 안내한다
        return hasChildren ? (
          <>
            <Popup.Header onBack={handleBack}>
              {t('common.wikiDeletePage', {
                context: 'title',
              })}
            </Popup.Header>
            <Popup.Content>
              <div role="alert">{t('common.wikiPageHasChildren')}</div>
            </Popup.Content>
          </>
        ) : (
          <ConfirmationStep
            title="common.wikiDeletePage"
            content="common.wikiAreYouSureYouWantToDeletePage"
            buttonContent="action.delete"
            onConfirm={handleDeleteConfirm}
            onBack={handleBack}
          />
        );
      default:
    }
  }

  const items = [
    {
      key: 'common.wikiCreateChildPage',
      icon: 'plus',
      onClick: () => openStep(StepTypes.NEW_PAGE),
    },
    canEdit && {
      key: 'common.wikiRenamePage',
      icon: 'pencil',
      onClick: () => openStep(StepTypes.RENAME),
    },
    canEdit && {
      key: 'common.wikiMovePage',
      icon: 'sitemap',
      onClick: () => openStep(StepTypes.MOVE),
    },
    isHtml &&
      canEdit && {
        key: 'common.wikiReplaceHtml',
        icon: 'upload',
        onClick: () => openStep(StepTypes.REPLACE_HTML),
      },
    isHtml &&
      page.isBodyLoaded && {
        key: 'common.wikiDownloadOriginal',
        icon: 'download',
        onClick: handleDownloadClick,
      },
    canChangePermission && {
      key: 'common.wikiPermission',
      icon: 'lock',
      onClick: () => openStep(StepTypes.PERMISSION),
    },
    { key: 'common.wikiRevisions', icon: 'history', onClick: handleRevisionsClick },
    canEdit && {
      key: page.isArchived ? 'common.wikiUnarchivePage' : 'common.wikiArchivePage',
      icon: 'archive',
      onClick: handleArchiveToggle,
    },
    canDelete && {
      key: 'common.wikiDeletePage',
      icon: 'trash alternate outline',
      onClick: () => openStep(StepTypes.DELETE),
    },
  ].filter(Boolean);

  return (
    <>
      <Popup.Header>
        {t('common.wikiPageActions', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        <Menu secondary vertical fluid className={styles.menu}>
          {items.map(({ key, icon, onClick }) => (
            <Menu.Item key={key} onClick={onClick}>
              <Icon name={icon} />
              {t(key)}
            </Menu.Item>
          ))}
        </Menu>
      </Popup.Content>
    </>
  );
});

WikiPageMenuContent.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onRevisionsOpen: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// 메뉴가 열린 사이 문서가 지워질 수 있어(소켓) 문서가 없으면 아무것도 그리지 않는다
const WikiPageMenu = React.memo(({ pageId, onRevisionsOpen, onClose }) => {
  const page = useSelector((state) => selectors.selectWikiPageById(state, pageId));

  if (!page) {
    return null;
  }

  return <WikiPageMenuContent page={page} onRevisionsOpen={onRevisionsOpen} onClose={onClose} />;
});

WikiPageMenu.propTypes = {
  pageId: PropTypes.string.isRequired,
  onRevisionsOpen: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default WikiPageMenu;
