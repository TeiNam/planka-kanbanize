/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useState } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';

import { getHtmlFileErrorKey } from './wiki-utils';

import styles from './WikiPageView.module.scss';

// HTML 파일 고르기 + 한계 안내. 크기·확장자가 맞지 않으면 올리기 전에 막고 null 을 넘긴다
const WikiHtmlFileField = React.memo(({ onChange }) => {
  const [t] = useTranslation();
  const [errorKey, setErrorKey] = useState(null);

  const handleChange = useCallback(
    ({ target }) => {
      const file = target.files[0] || null;
      const nextErrorKey = file && getHtmlFileErrorKey(file);

      setErrorKey(nextErrorKey);
      onChange(file && !nextErrorKey ? file : null);
    },
    [onChange],
  );

  return (
    <div className={styles.field}>
      <input
        type="file"
        accept=".html,.htm,text/html"
        aria-label={t('common.wikiHtmlFile')}
        onChange={handleChange}
      />
      <div className={styles.hint}>{t('common.wikiHtmlUploadHint')}</div>
      {errorKey && (
        <div role="alert" className={styles.error}>
          {t(errorKey)}
        </div>
      )}
    </div>
  );
});

WikiHtmlFileField.propTypes = {
  onChange: PropTypes.func.isRequired,
};

export default WikiHtmlFileField;
