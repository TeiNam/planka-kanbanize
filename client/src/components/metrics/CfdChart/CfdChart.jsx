/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import {
  AXIS_LINE,
  AXIS_TICK,
  ChartColors,
  formatShortDate,
  getOrdinalColors,
} from '../chartTheme';
import { ChartEmpty, ChartFrame, ChartTooltip } from '../ChartParts';

// CFD: 날짜별로 단계마다 카드 수를 쌓는다. 마지막 단계(완료)가 맨 아래에 오는 것이 표준이다.
const CfdChart = React.memo(({ data }) => {
  const [t] = useTranslation();

  // 단계 색은 목록 위치(워크플로 순서)로 정한다. 백로그가 가장 밝고 완료가 가장 어둡다.
  const series = useMemo(() => {
    const lists = data ? data.lists : [];
    const colors = getOrdinalColors(lists.length);

    return lists.map((list, index) => ({ id: list.listId, name: list.name, color: colors[index] }));
  }, [data]);

  // dataKey 는 이름이 아니라 listId 다. 같은 이름의 목록이 있어도 섞이지 않는다.
  const chartData = useMemo(
    () =>
      data
        ? data.dates.map((date, index) =>
            data.lists.reduce(
              (entry, list) => ({ ...entry, [list.listId]: list.counts[index] || 0 }),
              { date },
            ),
          )
        : [],
    [data],
  );

  if (series.length === 0 || chartData.length === 0) {
    return <ChartEmpty icon="chart area" />;
  }

  const colorById = Object.fromEntries(series.map((item) => [item.id, item.color]));

  // Recharts 는 먼저 그린 Area 를 맨 아래에 쌓는다.
  const stackedSeries = [...series].reverse();

  // 툴팁은 화면의 띠 순서(위 → 아래)대로 보여준다.
  const getTooltipContent = (payload, label) => ({
    title: formatShortDate(label),
    rows: [...payload].reverse().map((entry) => ({
      key: entry.dataKey,
      color: colorById[entry.dataKey],
      value: entry.value,
      name: entry.name,
    })),
  });

  return (
    <ChartFrame
      yUnit={t('common.metricsAxisCards')}
      legendItems={series.map((item) => ({ key: item.id, color: item.color, label: item.name }))}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={ChartColors.GRID} vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatShortDate}
            tick={AXIS_TICK}
            axisLine={AXIS_LINE}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip
            cursor={{ stroke: ChartColors.AXIS }}
            content={<ChartTooltip getContent={getTooltipContent} />}
          />
          {stackedSeries.map((item) => (
            <Area
              key={item.id}
              type="linear"
              dataKey={item.id}
              name={item.name}
              stackId="cfd"
              fill={item.color}
              fillOpacity={1}
              stroke={ChartColors.SURFACE}
              strokeWidth={2}
              activeDot={{ r: 4, fill: item.color, stroke: ChartColors.SURFACE, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
});

CfdChart.propTypes = {
  data: PropTypes.shape({
    dates: PropTypes.arrayOf(PropTypes.string).isRequired,
    lists: PropTypes.arrayOf(
      PropTypes.shape({
        listId: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
        counts: PropTypes.arrayOf(PropTypes.number).isRequired,
      }),
    ).isRequired,
  }),
};

CfdChart.defaultProps = {
  data: null,
};

export default CfdChart;
