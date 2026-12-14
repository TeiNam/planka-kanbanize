/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useCallback, useEffect, useId, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { format, subDays } from 'date-fns';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import api from '../../api';
import selectors from '../../selectors';
import CfdChart from './CfdChart';
import LeadTimeHistogram from './LeadTimeHistogram';
import RunChart from './RunChart';
import ThroughputChart from './ThroughputChart';
import WipAgingChart from './WipAgingChart';
import MetricsFilter from './MetricsFilter';
import MetricsSummary from './MetricsSummary';
import { ChartSkeleton } from './ChartParts';

import styles from './MetricsDashboard.module.scss';

const DEFAULT_FILTER = { days: 30, classOfServiceId: null };

const METRIC_FETCHERS = {
  cfd: api.fetchCfd,
  leadTime: api.fetchLeadTime,
  throughput: api.fetchThroughput,
  wipAging: api.fetchWipAging,
};

// 오늘을 포함한 최근 days 일. 서버가 날짜를 로컬 날짜로 해석하므로 UTC(toISOString)가 아닌 로컬 날짜를 보낸다.
const buildParams = ({ days, classOfServiceId }) => {
  const endDate = new Date();

  return {
    startDate: format(subDays(endDate, days - 1), 'yyyy-MM-dd'),
    endDate: format(endDate, 'yyyy-MM-dd'),
    ...(classOfServiceId && { classOfServiceId }),
  };
};

// 네 지표를 함께 불러온다. 하나가 실패해도 나머지는 보여주고, 실패 여부는 hasError 로 알린다.
const fetchAllMetrics = async (boardId, params, headers) => {
  const keys = Object.keys(METRIC_FETCHERS);

  const results = await Promise.allSettled(
    keys.map(async (key) => {
      const { item } = await METRIC_FETCHERS[key](boardId, params, headers);
      return item || null;
    }),
  );

  return keys.reduce(
    (metrics, key, index) => ({
      ...metrics,
      [key]: results[index].status === 'fulfilled' ? results[index].value : null,
    }),
    { hasError: results.some(({ status }) => status === 'rejected') },
  );
};

function MetricPanel({ title, caption, isLoading, className, children }) {
  const titleId = useId();

  return (
    <section className={classNames(styles.panel, className)} aria-labelledby={titleId}>
      <header className={styles.panelHeader}>
        <h3 id={titleId} className={styles.panelTitle}>
          {title}
        </h3>
        <p className={styles.panelCaption}>{caption}</p>
      </header>
      <div className={styles.panelBody}>{isLoading ? <ChartSkeleton /> : children}</div>
    </section>
  );
}

MetricPanel.propTypes = {
  title: PropTypes.string.isRequired,
  caption: PropTypes.string.isRequired,
  isLoading: PropTypes.bool.isRequired,
  className: PropTypes.string,
  children: PropTypes.node.isRequired,
};

MetricPanel.defaultProps = {
  className: undefined,
};

const MetricsDashboard = React.memo(({ boardId }) => {
  const [t] = useTranslation();
  const accessToken = useSelector(selectors.selectAccessToken);
  const titleId = useId();

  const [filter, setFilter] = useState(DEFAULT_FILTER);
  const [metrics, setMetrics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // 필터를 빠르게 바꾸면 늦게 온 이전 응답이 새 결과를 덮지 않도록 버린다.
  useEffect(() => {
    let isStale = false;
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

    setIsLoading(true);
    fetchAllMetrics(boardId, buildParams(filter), headers).then((nextMetrics) => {
      if (!isStale) {
        setMetrics(nextMetrics);
        setIsLoading(false);
      }
    });

    return () => {
      isStale = true;
    };
  }, [boardId, accessToken, filter]);

  // 같은 조건으로 다시 불러온다 (새 객체라서 effect 가 다시 돈다).
  const handleRetry = useCallback(() => {
    setFilter((currentFilter) => ({ ...currentFilter }));
  }, []);

  const isFirstLoad = metrics === null;
  const data = metrics || {};

  return (
    <section className={styles.wrapper} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div>
          <h2 id={titleId} className={styles.title}>
            {t('common.metricsDashboard')}
          </h2>
          <p className={styles.description}>{t('common.metricsDashboardDescription')}</p>
        </div>
        <MetricsFilter boardId={boardId} value={filter} onChange={setFilter} />
      </header>
      {data.hasError && (
        <div className={styles.notice} role="alert">
          {t('common.metricsLoadFailed')}
          <button type="button" className={styles.noticeAction} onClick={handleRetry}>
            {t('common.metricsRetry')}
          </button>
        </div>
      )}
      <div
        className={classNames(styles.content, isLoading && !isFirstLoad && styles.contentBusy)}
        aria-busy={isLoading}
      >
        <MetricsSummary
          leadTime={data.leadTime}
          throughput={data.throughput}
          wipAging={data.wipAging}
          isLoading={isFirstLoad}
        />
        <div className={styles.grid}>
          <MetricPanel
            title={t('common.metricsCfd')}
            caption={t('common.metricsCfdCaption')}
            isLoading={isFirstLoad}
            className={styles.panelCfd}
          >
            <CfdChart data={data.cfd} />
          </MetricPanel>
          <MetricPanel
            title={t('common.metricsWipAging')}
            caption={t('common.metricsWipAgingCaption')}
            isLoading={isFirstLoad}
            className={styles.panelWipAging}
          >
            <WipAgingChart data={data.wipAging} />
          </MetricPanel>
          <MetricPanel
            title={t('common.metricsWeeklyThroughput')}
            caption={t('common.metricsWeeklyThroughputCaption')}
            isLoading={isFirstLoad}
            className={styles.panelThroughput}
          >
            <ThroughputChart data={data.throughput} />
          </MetricPanel>
          <MetricPanel
            title={t('common.metricsLeadTimeDistribution')}
            caption={t('common.metricsLeadTimeDistributionCaption')}
            isLoading={isFirstLoad}
            className={styles.panelDistribution}
          >
            <LeadTimeHistogram data={data.leadTime} />
          </MetricPanel>
          <MetricPanel
            title={t('common.metricsLeadTimeTrend')}
            caption={t('common.metricsLeadTimeTrendCaption')}
            isLoading={isFirstLoad}
            className={styles.panelTrend}
          >
            <RunChart data={data.leadTime} />
          </MetricPanel>
        </div>
      </div>
    </section>
  );
});

MetricsDashboard.propTypes = {
  boardId: PropTypes.string.isRequired,
};

export default MetricsDashboard;
