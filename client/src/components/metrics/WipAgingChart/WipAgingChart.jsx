/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { AXIS_LINE, AXIS_TICK, ChartColors, StatusColors } from '../chartTheme';
import { ChartEmpty, ChartFrame, ChartTooltip } from '../ChartParts';

// 체류 일수 상태: 5일 미만 정상, 5~10일 주의, 10일 초과 위험.
const AgeStatuses = {
  GOOD: { key: 'good', color: StatusColors.GOOD, labelKey: 'common.metricsAgeUnder5' },
  WARNING: { key: 'warning', color: StatusColors.WARNING, labelKey: 'common.metricsAge5To10' },
  CRITICAL: { key: 'critical', color: StatusColors.CRITICAL, labelKey: 'common.metricsAgeOver10' },
};

const WARNING_AGE_DAYS = 5;
const CRITICAL_AGE_DAYS = 10;

const getAgeStatus = (ageDays) => {
  if (ageDays < WARNING_AGE_DAYS) {
    return AgeStatuses.GOOD;
  }

  return ageDays <= CRITICAL_AGE_DAYS ? AgeStatuses.WARNING : AgeStatuses.CRITICAL;
};

// 같은 컬럼·같은 일수의 점이 겹치지 않게 컬럼 안에서 좌우로 벌린다. 카드 순서 기반이라 매번 같은 자리다.
const JITTER_SLOTS = 5;
const JITTER_STEP = 0.1;
const getJitter = (index) => ((index % JITTER_SLOTS) - (JITTER_SLOTS - 1) / 2) * JITTER_STEP;

const MAX_TICK_LENGTH = 12;
const truncate = (text) =>
  text.length > MAX_TICK_LENGTH ? `${text.slice(0, MAX_TICK_LENGTH - 1)}…` : text;

const DOT_RADIUS = 5;
const HIT_RADIUS = 12;

// fill 은 Cell 에서 온 상태 색이다.
const renderDot = ({ cx, cy, fill }) => (
  <g>
    <circle cx={cx} cy={cy} r={HIT_RADIUS} fill="transparent" />
    <circle
      cx={cx}
      cy={cy}
      r={DOT_RADIUS}
      fill={fill}
      stroke={ChartColors.SURFACE}
      strokeWidth={2}
    />
  </g>
);

// WIP 에이징: 진행 중 카드가 지금 컬럼에 머문 일수를 컬럼별로 찍는다.
const WipAgingChart = React.memo(({ data }) => {
  const [t] = useTranslation();

  const lists = useMemo(() => (data ? data.lists : []), [data]);

  const points = useMemo(
    () =>
      lists.flatMap((list, listIndex) =>
        list.cards.map((card, cardIndex) => ({
          cardId: card.cardId,
          cardName: card.name,
          listName: list.name,
          ageDays: card.age,
          x: listIndex + getJitter(cardIndex),
        })),
      ),
    [lists],
  );

  if (points.length === 0) {
    return <ChartEmpty icon="hourglass outline" message={t('common.metricsNoCardsInProgress')} />;
  }

  const getTooltipContent = (payload) => {
    const { cardName, listName, ageDays } = payload[0].payload;
    const status = getAgeStatus(ageDays);

    return {
      title: cardName,
      rows: [
        {
          key: 'age',
          color: status.color,
          value: t('common.metricsDaysValue', { count: ageDays }),
          name: t(status.labelKey),
        },
        { key: 'list', value: listName, name: t('common.metricsColumn') },
      ],
    };
  };

  return (
    <ChartFrame
      yUnit={t('common.metricsAxisDaysInColumn')}
      legendItems={Object.values(AgeStatuses).map((status) => ({
        key: status.key,
        color: status.color,
        label: t(status.labelKey),
      }))}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={ChartColors.GRID} vertical={false} />
          <XAxis
            type="number"
            dataKey="x"
            domain={[-0.5, lists.length - 0.5]}
            ticks={lists.map((_, index) => index)}
            tickFormatter={(index) => (lists[index] ? truncate(lists[index].name) : '')}
            interval={0}
            tick={AXIS_TICK}
            axisLine={AXIS_LINE}
            tickLine={false}
          />
          <YAxis
            type="number"
            dataKey="ageDays"
            allowDecimals={false}
            tick={AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={36}
          />
          <Tooltip cursor={false} content={<ChartTooltip getContent={getTooltipContent} />} />
          <Scatter data={points} shape={renderDot} isAnimationActive={false}>
            {points.map((point) => (
              <Cell key={point.cardId} fill={getAgeStatus(point.ageDays).color} />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
});

WipAgingChart.propTypes = {
  data: PropTypes.shape({
    lists: PropTypes.arrayOf(
      PropTypes.shape({
        listId: PropTypes.string.isRequired,
        name: PropTypes.string.isRequired,
        cards: PropTypes.arrayOf(
          PropTypes.shape({
            cardId: PropTypes.string.isRequired,
            name: PropTypes.string.isRequired,
            age: PropTypes.number.isRequired,
          }),
        ).isRequired,
      }),
    ).isRequired,
  }),
};

WipAgingChart.defaultProps = {
  data: null,
};

export default WipAgingChart;
