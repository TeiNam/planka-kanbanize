/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';

import styles from './CalendarFilterChips.module.scss';

// 켬/끔 필터 칩. 색 견본과 이름이 함께 있어 범례 역할도 한다(색만으로 구분하지 않는다).
const CalendarFilterChips = React.memo(({ items, activeIds, onToggle }) => (
  <div className={styles.wrapper}>
    {items.map(({ id, name, color }) => {
      const isActive = activeIds.includes(id);

      return (
        <button
          key={id}
          type="button"
          aria-pressed={isActive}
          className={classNames(styles.chip, isActive && styles.chipActive)}
          onClick={() => onToggle(id)}
        >
          <span className={styles.swatch} style={{ backgroundColor: color }} />
          <span className={styles.name}>{name}</span>
        </button>
      );
    })}
  </div>
));

CalendarFilterChips.propTypes = {
  items: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      color: PropTypes.string.isRequired,
    }),
  ).isRequired,
  activeIds: PropTypes.arrayOf(PropTypes.string).isRequired,
  onToggle: PropTypes.func.isRequired,
};

export default CalendarFilterChips;
