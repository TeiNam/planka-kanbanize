/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';

import { ChartSkeleton } from './ChartParts';

import styles from './MetricsSummary.module.scss';

function StatValue({ value, unit }) {
  if (value === null) {
    return '–';
  }

  return (
    <>
      {value}
      <span className={styles.unit}>{unit}</span>
    </>
  );
}

StatValue.propTypes = {
  value: PropTypes.number,
  unit: PropTypes.string.isRequired,
};

StatValue.defaultProps = {
  value: null,
};

// 핵심 수치 줄. 85% 리드타임이 대표 수치이고, 나머지는 그 숫자를 읽는 데 필요한 맥락이다.
const MetricsSummary = React.memo(({ leadTime, throughput, wipAging, isLoading }) => {
  const [t] = useTranslation();

  const completedCount = leadTime ? leadTime.values.length : null;
  const hasCompletedCards = completedCount > 0;

  const stats = [
    {
      key: 'median',
      label: t('common.metricsMedianLeadTime'),
      value: hasCompletedCards ? leadTime.median : null,
      unit: t('common.metricsDaysUnit'),
    },
    {
      key: 'completed',
      label: t('common.metricsCompletedCards'),
      value: completedCount,
      unit: t('common.metricsCardsUnit'),
    },
    {
      key: 'throughput',
      label: t('common.metricsWeeklyThroughput'),
      value: throughput ? throughput.average : null,
      unit: t('common.metricsPerWeekUnit'),
    },
    {
      key: 'wip',
      label: t('common.metricsCardsInProgress'),
      value: wipAging ? wipAging.lists.reduce((sum, list) => sum + list.cards.length, 0) : null,
      unit: t('common.metricsCardsUnit'),
    },
  ];

  let heroCaption = null;
  if (hasCompletedCards) {
    heroCaption = t('common.metricsLeadTime85Caption', {
      total: completedCount,
      days: t('common.metricsDaysValue', { count: leadTime.percentile85 }),
    });
  } else if (leadTime) {
    heroCaption = t('common.metricsNoCompletedCards');
  }

  return (
    <dl className={styles.summary}>
      <div className={classNames(styles.stat, styles.statHero)}>
        <dt className={styles.label}>{t('common.metricsLeadTime85')}</dt>
        <dd className={classNames(styles.value, styles.valueHero)}>
          {isLoading ? (
            <ChartSkeleton className={styles.skeletonHero} />
          ) : (
            <StatValue
              value={hasCompletedCards ? leadTime.percentile85 : null}
              unit={t('common.metricsDaysUnit')}
            />
          )}
        </dd>
        {!isLoading && heroCaption && <dd className={styles.caption}>{heroCaption}</dd>}
      </div>
      {stats.map((stat) => (
        <div key={stat.key} className={styles.stat}>
          <dt className={styles.label}>{stat.label}</dt>
          <dd className={styles.value}>
            {isLoading ? (
              <ChartSkeleton className={styles.skeleton} />
            ) : (
              <StatValue value={stat.value} unit={stat.unit} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
});

MetricsSummary.propTypes = {
  leadTime: PropTypes.shape({
    values: PropTypes.arrayOf(PropTypes.number).isRequired,
    percentile85: PropTypes.number.isRequired,
    median: PropTypes.number,
  }),
  throughput: PropTypes.shape({
    average: PropTypes.number,
  }),
  wipAging: PropTypes.shape({
    lists: PropTypes.arrayOf(
      PropTypes.shape({
        cards: PropTypes.arrayOf(PropTypes.shape({})).isRequired,
      }),
    ).isRequired,
  }),
  isLoading: PropTypes.bool,
};

MetricsSummary.defaultProps = {
  leadTime: null,
  throughput: null,
  wipAging: null,
  isLoading: false,
};

export default MetricsSummary;
