/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Form, Input } from 'semantic-ui-react';
import { Popup } from '../../lib/custom-ui';

import entryActions from '../../entry-actions';
import WikiHtmlFileField from './WikiHtmlFileField';

import { MAX_TITLE_LENGTH } from './wiki-utils';

import styles from './WikiPageView.module.scss';

const PageTypes = {
  MARKDOWN: 'markdown',
  HTML: 'html',
};

// 새 문서: Markdown 문서 또는 HTML 파일 올리기. parentId 가 있으면 그 문서 아래에 만든다
const WikiNewPageStep = React.memo(({ projectId, parentId, onBack, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();

  const [type, setType] = useState(PageTypes.MARKDOWN);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState(null);

  const cleanTitle = title.trim();
  const isSubmittable = type === PageTypes.MARKDOWN ? !!cleanTitle : !!file;

  const handleTitleChange = useCallback((_, { value }) => {
    setTitle(value);
  }, []);

  const handleSubmit = useCallback(() => {
    if (!isSubmittable) {
      return;
    }

    if (type === PageTypes.MARKDOWN) {
      dispatch(entryActions.createWikiPage(projectId, { title: cleanTitle, body: '', parentId }));
    } else {
      // 제목이 비면 서버가 파일 이름(확장자 뺌)을 쓴다
      dispatch(
        entryActions.createHtmlWikiPage(projectId, {
          file,
          title: cleanTitle || undefined,
          parentId,
        }),
      );
    }

    onClose();
  }, [projectId, parentId, type, cleanTitle, file, isSubmittable, dispatch, onClose]);

  return (
    <>
      <Popup.Header onBack={onBack}>
        {t(parentId ? 'common.wikiCreateChildPage' : 'common.wikiNewPage', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        <Button.Group fluid size="small" className={styles.typeSwitch}>
          <Button
            type="button"
            active={type === PageTypes.MARKDOWN}
            content={t('common.wikiMarkdownPage')}
            onClick={() => setType(PageTypes.MARKDOWN)}
          />
          <Button
            type="button"
            active={type === PageTypes.HTML}
            content={t('common.wikiHtmlPage')}
            onClick={() => setType(PageTypes.HTML)}
          />
        </Button.Group>
        <Form onSubmit={handleSubmit}>
          <div className={styles.fieldLabel}>{t('common.title')}</div>
          <Input
            fluid
            autoFocus
            value={title}
            maxLength={MAX_TITLE_LENGTH}
            placeholder={type === PageTypes.HTML ? t('common.wikiTitleFromFileName') : undefined}
            className={styles.field}
            onChange={handleTitleChange}
          />
          {type === PageTypes.HTML && <WikiHtmlFileField onChange={setFile} />}
          <Button positive disabled={!isSubmittable} content={t('common.wikiCreatePage')} />
        </Form>
      </Popup.Content>
    </>
  );
});

WikiNewPageStep.propTypes = {
  projectId: PropTypes.string.isRequired,
  parentId: PropTypes.string,
  onBack: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};

WikiNewPageStep.defaultProps = {
  parentId: null,
  onBack: undefined,
};

export default WikiNewPageStep;
