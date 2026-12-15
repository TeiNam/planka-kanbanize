import React from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import { Popup } from '../../../lib/custom-ui';

import WikiLinksSection from './WikiLinksSection';

const WikiLinkStep = React.memo(({ cardId, canEdit }) => {
  const [t] = useTranslation();

  return (
    <>
      <Popup.Header>{t('common.wikiRelatedPages')}</Popup.Header>
      <Popup.Content>
        <WikiLinksSection cardId={cardId} canEdit={canEdit} />
      </Popup.Content>
    </>
  );
});

WikiLinkStep.propTypes = {
  cardId: PropTypes.string.isRequired,
  canEdit: PropTypes.bool.isRequired,
};

export default WikiLinkStep;
