/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Input, Message } from 'semantic-ui-react';

import entryActions from '../../entry-actions';
import MarkdownEditor from '../common/MarkdownEditor';
import { isBodyTooLarge } from './wiki-utils';

import styles from './WikiPageView.module.scss';

const MAX_TITLE_LENGTH = 256;

// 제목 + Markdown 본문 편집. 편집을 시작한 판(baseVersion)을 들고 있다가 저장 때 싣는다.
// 문서 판이 baseVersion 과 달라지면(409 뒤 다시 받음, 또는 소켓으로 남이 고침) 내 내용이 그대로
// 저장된 것이 아닌 한 편집 내용을 지키고 안내만 한다. 저장 버튼은 막는다(같은 baseVersion 은 또 409).
const WikiPageEditor = React.memo(({ page, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();

  const [baseVersion, setBaseVersion] = useState(page.version);
  const [title, setTitle] = useState(page.title);
  const [body, setBody] = useState(page.body || '');
  // 마지막으로 보낸 { title, body }. 새 판이 이것과 같으면 내 저장으로 본다
  const [sent, setSent] = useState(null);

  const cleanTitle = title.trim();
  const isTooLarge = isBodyTooLarge(body);
  const isVersionChanged = page.version !== baseVersion;
  const isMine = page.isBodyLoaded && page.title === cleanTitle && page.body === body;
  const isSentSaved =
    !!sent && page.isBodyLoaded && page.title === sent.title && page.body === sent.body;
  const isConflict = isVersionChanged && !isMine && !isSentSaved;

  // 내 저장이 새 판으로 돌아왔으면 읽기 화면으로. 그 뒤 더 입력했으면 새 판을 기준으로 이어서 편집
  useEffect(() => {
    if (!isVersionChanged) {
      return;
    }

    if (isMine) {
      onClose();
    } else if (isSentSaved) {
      setBaseVersion(page.version);
    }
  }, [isVersionChanged, isMine, isSentSaved, page.version, onClose]);

  const handleTitleChange = useCallback((_, { value }) => {
    setTitle(value);
  }, []);

  // Esc 로 편집 내용을 잃지 않게 편집기의 취소는 무시하고 "취소" 버튼으로만 닫는다
  const handleEditorCancel = useCallback(() => {}, []);

  const handleSave = useCallback(() => {
    if (!cleanTitle || isTooLarge || isConflict) {
      return;
    }

    if (cleanTitle === page.title && body === page.body) {
      onClose();
      return;
    }

    setSent({ title: cleanTitle, body });
    dispatch(entryActions.updateWikiPage(page.id, { title: cleanTitle, body, baseVersion }));
  }, [
    page.id,
    page.title,
    page.body,
    cleanTitle,
    body,
    baseVersion,
    isTooLarge,
    isConflict,
    dispatch,
    onClose,
  ]);

  return (
    <div className={styles.editor}>
      {isConflict && <Message warning role="alert" content={t('common.wikiEditConflict')} />}
      <Input
        fluid
        value={title}
        maxLength={MAX_TITLE_LENGTH}
        aria-label={t('common.title')}
        className={styles.titleField}
        onChange={handleTitleChange}
      />
      <MarkdownEditor
        defaultValue={page.body || ''}
        isError={isTooLarge}
        onChange={setBody}
        onSubmit={handleSave}
        onCancel={handleEditorCancel}
      />
      {isTooLarge && (
        <div role="alert" className={styles.error}>
          {t('common.wikiBodyTooLarge')}
        </div>
      )}
      <div className={styles.editorControls}>
        <Button
          positive
          disabled={!cleanTitle || isTooLarge || isConflict}
          content={t('action.save')}
          onClick={handleSave}
        />
        <Button basic content={t('action.cancel')} onClick={onClose} />
      </div>
    </div>
  );
});

WikiPageEditor.propTypes = {
  page: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onClose: PropTypes.func.isRequired,
};

export default WikiPageEditor;
