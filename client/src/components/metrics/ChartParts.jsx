/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { useTranslation } from 'react-i18next';
import { Icon } from 'semantic-ui-react';

import styles from './ChartParts.module.scss';

const LegendItemPropType = PropTypes.shape({
  key: PropTypes.string.isRequired,
  color: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
});

// 차트 영역 + 축 단위 + 범례. plot 이 남은 높이를 채워야 ResponsiveContainer 가 크기를 잴 수 있다.
export function ChartFrame({ yUnit, xUnit, legendItems, children }) {
  return (
    <div className={styles.frame}>
      {yUnit && <span className={styles.unit}>{yUnit}</span>}
      <div className={styles.plot}>{children}</div>
      {xUnit && <span className={classNames(styles.unit, styles.xUnit)}>{xUnit}</span>}
      {legendItems && (
        <ul className={styles.legend}>
          {legendItems.map((item) => (
            <li key={item.key} className={styles.legendItem}>
              <span className={styles.swatch} style={{ backgroundColor: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

ChartFrame.propTypes = {
  yUnit: PropTypes.string,
  xUnit: PropTypes.string,
  legendItems: PropTypes.arrayOf(LegendItemPropType),
  children: PropTypes.node.isRequired,
};

ChartFrame.defaultProps = {
  yUnit: undefined,
  xUnit: undefined,
  legendItems: undefined,
};

// Recharts Tooltip 의 content 로 넘긴다. active/payload/label 은 Recharts 가 주입한다.
export function ChartTooltip({ active, payload, label, getContent }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const { title, rows } = getContent(payload, label);

  return (
    <div className={styles.tooltip}>
      {title && <div className={styles.tooltipTitle}>{title}</div>}
      {rows.map((row) => (
        <div key={row.key} className={styles.tooltipRow}>
          {row.color && <span className={styles.swatch} style={{ backgroundColor: row.color }} />}
          <span className={styles.tooltipValue}>{row.value}</span>
          {row.name && <span className={styles.tooltipName}>{row.name}</span>}
        </div>
      ))}
    </div>
  );
}

ChartTooltip.propTypes = {
  active: PropTypes.bool,
  payload: PropTypes.arrayOf(PropTypes.shape({})),
  label: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  getContent: PropTypes.func.isRequired,
};

ChartTooltip.defaultProps = {
  active: false,
  payload: [],
  label: undefined,
};

export function ChartEmpty({ icon, message }) {
  const [t] = useTranslation();

  return (
    <div className={styles.empty}>
      <Icon name={icon} className={styles.emptyIcon} />
      <p className={styles.emptyMessage}>{message || t('common.metricsNoData')}</p>
    </div>
  );
}

ChartEmpty.propTypes = {
  icon: PropTypes.string,
  message: PropTypes.string,
};

ChartEmpty.defaultProps = {
  icon: 'chart bar outline',
  message: undefined,
};

// 첫 로딩 동안 내용 자리를 지키는 스켈레톤 (스피너 대신).
export function ChartSkeleton({ className }) {
  return <span className={classNames(styles.skeleton, className)} aria-hidden="true" />;
}

ChartSkeleton.propTypes = {
  className: PropTypes.string,
};

ChartSkeleton.defaultProps = {
  className: undefined,
};
