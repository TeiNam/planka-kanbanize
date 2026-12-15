/*!
 * 관리 화면 일반 탭: 좌측 상단 로고·로그인 화면·탭 제목에 보일 이름
 */

import React, { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Button, Form, Tab } from 'semantic-ui-react';
import { Input } from '../../../lib/custom-ui';

import selectors from '../../../selectors';
import entryActions from '../../../entry-actions';
import { DEFAULT_INSTANCE_NAME, INSTANCE_NAME_MAX_LENGTH } from '../../../constants/InstanceName';

import styles from './GeneralPane.module.scss';

const GeneralPane = React.memo(() => {
  const config = useSelector(selectors.selectConfig);

  const dispatch = useDispatch();
  const [t] = useTranslation();

  const savedName = config.instanceName || null;
  const [name, setName] = useState(savedName || '');

  // 공백만 넣으면 지운 것(null, PLANKA 로 보임)으로 본다
  const cleanName = name.trim() || null;
  const isModified = cleanName !== savedName;

  const handleNameChange = useCallback((_, { value }) => {
    setName(value);
  }, []);

  const handleSubmit = useCallback(() => {
    dispatch(entryActions.updateConfig({ instanceName: cleanName }));
  }, [dispatch, cleanName]);

  return (
    <Tab.Pane attached={false} className={styles.wrapper}>
      <Form onSubmit={handleSubmit}>
        <label htmlFor="instanceName" className={styles.text}>
          {t('common.instanceName')}
        </label>
        <Input
          fluid
          id="instanceName"
          name="instanceName"
          value={name}
          placeholder={DEFAULT_INSTANCE_NAME}
          maxLength={INSTANCE_NAME_MAX_LENGTH}
          className={styles.field}
          onChange={handleNameChange}
        />
        <p className={styles.description}>{t('common.instanceNameDescription')}</p>
        <Button positive disabled={!isModified} content={t('action.save')} />
      </Form>
    </Tab.Pane>
  );
});

export default GeneralPane;
