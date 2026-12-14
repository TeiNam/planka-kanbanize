/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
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

import { AXIS_LINE, AXIS_TICK, ChartColors, REFERENCE_DASH, formatShortDate } from '../chartTheme';
import { ChartEmpty, ChartFrame, ChartTooltip } from '../ChartParts';

// 주간 처리량: 주마다 완료한 카드 수와 기간 평균.
const ThroughputChart = React.memo(({ data }) => {
  const [t] = useTranslation();

  if (!data || data.weeks.length === 0) {
    return <ChartEmpty />;
  }

  const getTooltipContent = (payload) => {
    const { weekStart, count } = payload[0].payload;

    return {
      title: t('common.metricsWeekOf', { date: formatShortDate(weekStart) }),
      rows: [{ key: 'count', value: t('common.metricsCardsValue', { count }) }],
    };
  };

  return (
    <ChartFrame yUnit={t('common.metricsAxisCards')}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data.weeks} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={ChartColors.GRID} vertical={false} />
          <XAxis
            dataKey="weekStart"
            tickFormatter={formatShortDate}
            tick={AXIS_TICK}
            axisLine={AXIS_LINE}
            tickLine={false}
            minTickGap={16}
          />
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
          {data.average > 0 && (
            <ReferenceLine
              y={data.average}
              stroke={ChartColors.INK_SECONDARY}
              strokeDasharray={REFERENCE_DASH}
              strokeWidth={1.5}
              label={{
                value: t('common.metricsAverageLabel', { value: data.average }),
                position: 'insideTopRight',
                fill: ChartColors.INK,
                fontSize: 11,
              }}
            />
          )}
          <Bar
            dataKey="count"
            fill={ChartColors.SERIES}
            maxBarSize={24}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
});

ThroughputChart.propTypes = {
  data: PropTypes.shape({
    weeks: PropTypes.arrayOf(
      PropTypes.shape({
        weekStart: PropTypes.string.isRequired,
        count: PropTypes.number.isRequired,
      }),
    ).isRequired,
    average: PropTypes.number,
  }),
};

ThroughputChart.defaultProps = {
  data: null,
};

export default ThroughputChart;
