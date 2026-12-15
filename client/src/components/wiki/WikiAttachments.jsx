/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Form, Icon, Input, Message } from 'semantic-ui-react';
import { Popup } from '../../lib/custom-ui';
import { usePopup } from '../../lib/popup';

import selectors from '../../selectors';
import entryActions from '../../entry-actions';
import { useSteps } from '../../hooks';
import ConfirmationStep from '../common/ConfirmationStep';
import { hasForbiddenFileNameChars } from './wiki-utils';

import styles from './WikiAttachments.module.scss';

const MAX_NAME_LENGTH = 128;

const StepTypes = {
  DELETE: 'DELETE',
};

// 이름 바꾸기 + 지우기(확인 단계)
const AttachmentEditStep = React.memo(({ attachment, onClose }) => {
  const dispatch = useDispatch();
  const [t] = useTranslation();
  const [step, openStep, handleBack] = useSteps();
  const [name, setName] = useState(attachment.name);

  const handleSubmit = useCallback(() => {
    const cleanName = name.trim();

    if (cleanName && cleanName !== attachment.name) {
      dispatch(
        entryActions.updateWikiPageAttachment(attachment.id, {
          name: cleanName,
        }),
      );
    }

    onClose();
  }, [attachment.id, attachment.name, name, dispatch, onClose]);

  const handleDeleteConfirm = useCallback(() => {
    dispatch(entryActions.deleteWikiPageAttachment(attachment.id));
  }, [attachment.id, dispatch]);

  if (step && step.type === StepTypes.DELETE) {
    return (
      <ConfirmationStep
        title="common.deleteAttachment"
        content="common.areYouSureYouWantToDeleteThisAttachment"
        buttonContent="action.deleteAttachment"
        onConfirm={handleDeleteConfirm}
        onBack={handleBack}
      />
    );
  }

  return (
    <>
      <Popup.Header>
        {t('common.editAttachment', {
          context: 'title',
        })}
      </Popup.Header>
      <Popup.Content>
        <Form onSubmit={handleSubmit}>
          <Input
            fluid
            autoFocus
            value={name}
            maxLength={MAX_NAME_LENGTH}
            className={styles.field}
            onChange={(_, { value }) => setName(value)}
          />
          <Button positive content={t('action.save')} />
        </Form>
        <Button
          basic
          content={t('action.delete')}
          className={styles.deleteButton}
          onClick={() => openStep(StepTypes.DELETE)}
        />
      </Popup.Content>
    </>
  );
});

AttachmentEditStep.propTypes = {
  attachment: PropTypes.object.isRequired, // eslint-disable-line react/forbid-prop-types
  onClose: PropTypes.func.isRequired,
};

// 문서 첨부: 누구나 내려받고, 편집 권한이 있으면 올리기·이름 바꾸기·지우기
const WikiAttachments = React.memo(({ pageId, canEdit }) => {
  const selectAttachmentsByWikiPageId = useMemo(
    () => selectors.makeSelectAttachmentsByWikiPageId(),
    [],
  );

  const attachments = useSelector((state) => selectAttachmentsByWikiPageId(state, pageId));

  const dispatch = useDispatch();
  const [t] = useTranslation();
  const fileInputRef = useRef(null);
  const [hasInvalidFileName, setHasInvalidFileName] = useState(false);

  const EditPopup = usePopup(AttachmentEditStep);

  const handleFileChange = useCallback(
    ({ target }) => {
      const files = Array.from(target.files);
      // 파일 이름이 내려받기 URL 에 들어가므로 # ? % 가 든 파일은 올리지 않는다
      setHasInvalidFileName(files.some((file) => hasForbiddenFileNameChars(file.name)));

      files
        .filter((file) => !hasForbiddenFileNameChars(file.name))
        .forEach((file) => {
          dispatch(
            entryActions.createWikiPageAttachment(pageId, {
              file,
              name: file.name,
            }),
          );
        });

      // 같은 파일을 다시 고를 수 있게 비운다
      target.value = ''; // eslint-disable-line no-param-reassign
    },
    [pageId, dispatch],
  );

  if (attachments.length === 0 && !canEdit) {
    return null;
  }

  return (
    <section className={styles.wrapper}>
      <div className={styles.heading}>
        <Icon name="attach" />
        {t('common.attachments')}
      </div>
      <ul className={styles.list}>
        {attachments.map((attachment) => (
          <li key={attachment.id} className={styles.item}>
            <a href={attachment.data.url} target="_blank" rel="noreferrer" className={styles.link}>
              {attachment.data.thumbnailUrls ? (
                <img
                  src={attachment.data.thumbnailUrls.outside360}
                  alt=""
                  width={48}
                  height={36}
                  loading="lazy"
                  className={styles.thumbnail}
                />
              ) : (
                <Icon name="file outline" className={styles.fileIcon} />
              )}
              <span className={styles.name}>{attachment.name}</span>
            </a>
            {canEdit && (
              <EditPopup attachment={attachment}>
                <Button
                  basic
                  icon="pencil"
                  size="mini"
                  aria-label={t('common.editAttachment', { context: 'title' })}
                  className={styles.editButton}
                />
              </EditPopup>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <>
          <input
            ref={fileInputRef}
            multiple
            hidden
            type="file"
            aria-label={t('common.wikiAddAttachment')}
            onChange={handleFileChange}
          />
          <Button basic size="small" onClick={() => fileInputRef.current.click()}>
            <Icon name="plus" />
            {t('common.wikiAddAttachment')}
          </Button>
          {hasInvalidFileName && (
            <Message negative size="tiny" content={t('common.wikiFileNameInvalid')} />
          )}
        </>
      )}
    </section>
  );
});

WikiAttachments.propTypes = {
  pageId: PropTypes.string.isRequired,
  canEdit: PropTypes.bool.isRequired,
};

export default WikiAttachments;
