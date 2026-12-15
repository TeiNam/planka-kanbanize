/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Icon, Message } from 'semantic-ui-react';

// 위키 작업 실패 안내. messageKey 는 사가가 서버 오류에 맞춰 고른 문구 키
const WikiActionFailedToast = React.memo(({ messageKey }) => {
  const [t] = useTranslation();

  return (
    <Message visible negative size="tiny">
      <Icon name="warning circle" />
      {t(messageKey)}
    </Message>
  );
});

WikiActionFailedToast.propTypes = {
  messageKey: PropTypes.string.isRequired,
};

export default WikiActionFailedToast;
