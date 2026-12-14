/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { Dropdown } from 'semantic-ui-react';

import selectors from '../../selectors';

import styles from './MetricsFilter.module.scss';

const PERIOD_PRESETS = [7, 14, 30, 90, 180, 365];

// 기간 프리셋과 서비스 등급(CoS). 고르는 즉시 적용한다 (적용 버튼 없음).
const MetricsFilter = React.memo(({ boardId, value, onChange }) => {
  const [t] = useTranslation();

  const selectClassesOfService = useMemo(() => selectors.makeSelectClassesOfServiceByBoardId(), []);
  const classesOfService = useSelector((state) => selectClassesOfService(state, boardId));

  const cosOptions = useMemo(
    () =>
      (classesOfService || []).map((cos) => ({
        key: cos.id,
        value: cos.id,
        text: cos.name,
        label: { color: cos.color, empty: true, circular: true },
      })),
    [classesOfService],
  );

  return (
    <div className={styles.wrapper}>
      <div role="group" aria-label={t('common.metricsPeriod')} className={styles.periods}>
        {PERIOD_PRESETS.map((days) => {
          const isActive = value.days === days;

          return (
            <button
              key={days}
              type="button"
              aria-pressed={isActive}
              title={t('common.metricsPeriodPresetTitle', { days })}
              className={classNames(styles.period, isActive && styles.periodActive)}
              onClick={() => onChange({ ...value, days })}
            >
              {t('common.metricsPeriodPreset', { days })}
            </button>
          );
        })}
      </div>
      {cosOptions.length > 0 && (
        <Dropdown
          selection
          clearable
          aria-label={t('common.metricsClassOfService')}
          placeholder={t('common.metricsAllClassesOfService')}
          options={cosOptions}
          value={value.classOfServiceId || ''}
          className={styles.cos}
          onChange={(_, { value: classOfServiceId }) =>
            onChange({ ...value, classOfServiceId: classOfServiceId || null })
          }
        />
      )}
    </div>
  );
});

MetricsFilter.propTypes = {
  boardId: PropTypes.string.isRequired,
  value: PropTypes.shape({
    days: PropTypes.number.isRequired,
    classOfServiceId: PropTypes.string,
  }).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default MetricsFilter;
