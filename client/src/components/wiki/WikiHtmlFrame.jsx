/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';

import styles from './WikiPageView.module.scss';

// 보안 경계: allow-same-origin·allow-forms·allow-top-navigation 을 절대 넣지 않는다.
// 불투명 출처라 문서 안 스크립트가 Planka 쿠키·localStorage·부모 화면에 닿지 못한다.
const SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

const WikiHtmlFrame = React.memo(({ html, title }) => (
  <iframe title={title} sandbox={SANDBOX} srcDoc={html} className={styles.htmlFrame} />
));

WikiHtmlFrame.propTypes = {
  html: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
};

export default WikiHtmlFrame;
