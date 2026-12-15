/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import PropTypes from 'prop-types';

// 주간 그리드(일~토 7열). 날짜 머리만 그리는 최소 버전 — 종일 줄·시간 칸은 다음 단계에서 채운다.
const CalendarWeekGrid = React.memo(({ days }) => (
  <div role="grid">
    <div role="row">
      {days.map(({ date, day }) => (
        <div key={date} role="columnheader">
          {day}
        </div>
      ))}
    </div>
  </div>
));

CalendarWeekGrid.propTypes = {
  days: PropTypes.arrayOf(PropTypes.shape({ date: PropTypes.string.isRequired })).isRequired,
};

export default CalendarWeekGrid;
