/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { AXIS_LINE, AXIS_TICK, ChartColors, REFERENCE_DASH } from '../chartTheme';
import { ChartEmpty, ChartFrame, ChartTooltip } from '../ChartParts';

const DOT_RADIUS = 4;
const HIT_RADIUS = 12;

// 점 하나 = 카드 하나. 흰 테두리로 겹친 점을 가르고, 투명한 큰 원으로 마우스 대상 영역을 넓힌다.
const renderDot = ({ cx, cy }) => (
  <g>
    <circle cx={cx} cy={cy} r={HIT_RADIUS} fill="transparent" />
    <circle
      cx={cx}
      cy={cy}
      r={DOT_RADIUS}
      fill={ChartColors.SERIES}
      stroke={ChartColors.SURFACE}
      strokeWidth={2}
    />
  </g>
);

// 리드타임 Run Chart: 완료 순서대로 카드별 리드타임을 찍고 85% 기준선을 긋는다.
// 처리량은 단위가 달라 같은 축에 두지 않는다 (ThroughputChart 로 분리).
const RunChart = React.memo(({ data }) => {
  const [t] = useTranslation();

  const points = useMemo(
    () => (data ? data.values.map((days, index) => ({ order: index + 1, days })) : []),
    [data],
  );

  if (points.length === 0) {
    return <ChartEmpty icon="chart line" />;
  }

  const getTooltipContent = (payload) => {
    const { order, days } = payload[0].payload;

    return {
      title: t('common.metricsCardNumber', { value: order }),
      rows: [
        {
          key: 'days',
          value: t('common.metricsDaysValue', { count: days }),
          name: t('common.metricsLeadTime'),
        },
      ],
    };
  };

  return (
    <ChartFrame
      yUnit={t('common.metricsAxisLeadTimeDays')}
      xUnit={t('common.metricsAxisCompletionOrder')}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={ChartColors.GRID} vertical={false} />
          <XAxis
            type="number"
            dataKey="order"
            domain={[1, 'dataMax']}
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={AXIS_LINE}
            tickLine={false}
          />
          <YAxis
            type="number"
            dataKey="days"
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip cursor={false} content={<ChartTooltip getContent={getTooltipContent} />} />
          <ReferenceLine
            y={data.percentile85}
            stroke={ChartColors.INK_SECONDARY}
            strokeDasharray={REFERENCE_DASH}
            strokeWidth={1.5}
            label={{
              value: t('common.metricsPercentile85Label', {
                value: t('common.metricsDaysValue', { count: data.percentile85 }),
              }),
              position: 'insideTopRight',
              fill: ChartColors.INK,
              fontSize: 11,
            }}
          />
          <Scatter
            name={t('common.metricsLeadTime')}
            data={points}
            shape={renderDot}
            isAnimationActive={false}
          />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
});

RunChart.propTypes = {
  data: PropTypes.shape({
    values: PropTypes.arrayOf(PropTypes.number).isRequired,
    percentile85: PropTypes.number.isRequired,
  }),
};

RunChart.defaultProps = {
  data: null,
};

export default RunChart;
