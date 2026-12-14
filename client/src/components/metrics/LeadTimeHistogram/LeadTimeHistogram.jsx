/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { AXIS_LINE, AXIS_TICK, ChartColors, REFERENCE_DASH } from '../chartTheme';
import { ChartEmpty, ChartFrame, ChartTooltip } from '../ChartParts';

// 히스토그램 구간 크기 (일)
const BUCKET_SIZE = 2;

// 리드타임을 BUCKET_SIZE 일 구간으로 센다. 마지막 구간이 최댓값을 포함하도록 구간 수를 정한다.
const buildBuckets = (values) =>
  Array.from({ length: Math.floor(Math.max(...values) / BUCKET_SIZE) + 1 }, (_, index) => {
    const start = index * BUCKET_SIZE;

    return {
      label: String(start),
      start,
      count: values.filter((value) => value >= start && value < start + BUCKET_SIZE).length,
    };
  });

const LeadTimeHistogram = React.memo(({ data }) => {
  const [t] = useTranslation();

  const buckets = useMemo(
    () => (data && data.values.length > 0 ? buildBuckets(data.values) : []),
    [data],
  );

  if (buckets.length === 0) {
    return <ChartEmpty />;
  }

  const { percentile85 } = data;

  const getTooltipContent = (payload) => {
    const { start, count } = payload[0].payload;

    return {
      title: t('common.metricsDaysRange', { from: start, to: start + BUCKET_SIZE }),
      rows: [{ key: 'count', value: t('common.metricsCardsValue', { count }) }],
    };
  };

  return (
    <ChartFrame yUnit={t('common.metricsAxisCards')} xUnit={t('common.metricsAxisLeadTimeDays')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={buckets}
          margin={{ top: 20, right: 32, bottom: 0, left: 0 }}
          barCategoryGap={2}
        >
          <CartesianGrid stroke={ChartColors.GRID} vertical={false} />
          <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
          <YAxis
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip
            cursor={{ fill: ChartColors.GRID }}
            content={<ChartTooltip getContent={getTooltipContent} />}
          />
          <ReferenceLine
            x={String(Math.floor(percentile85 / BUCKET_SIZE) * BUCKET_SIZE)}
            stroke={ChartColors.INK_SECONDARY}
            strokeDasharray={REFERENCE_DASH}
            strokeWidth={1.5}
            label={{
              value: t('common.metricsPercentile85Label', {
                value: t('common.metricsDaysValue', { count: percentile85 }),
              }),
              position: 'top',
              fill: ChartColors.INK,
              fontSize: 11,
            }}
          />
          <Bar
            dataKey="count"
            fill={ChartColors.SERIES}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
});

LeadTimeHistogram.propTypes = {
  data: PropTypes.shape({
    values: PropTypes.arrayOf(PropTypes.number).isRequired,
    percentile85: PropTypes.number.isRequired,
  }),
};

LeadTimeHistogram.defaultProps = {
  data: null,
};

export default LeadTimeHistogram;
