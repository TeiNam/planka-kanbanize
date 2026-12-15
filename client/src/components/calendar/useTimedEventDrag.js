/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import { HOUR_HEIGHT_PX, moveTimedEvent, resizeTimedEvent } from '../../utils/calendar-week';

// 이만큼 움직여야 끌기로 본다 — 더 작으면 클릭(수정 팝업)
const DRAG_THRESHOLD_PX = 3;
const MINUTES_PER_HOUR = 60;
const LAST_DAY_INDEX = 6;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const isSameRange = (a, b) =>
  new Date(a.startAt).getTime() === new Date(b.startAt).getTime() &&
  new Date(a.endAt).getTime() === new Date(b.endAt).getTime();

/**
 * 주간 시간 일정 블록의 끌어 옮기기·늘이기(Pointer Events).
 * 블록을 끌면 위아래로 시각, 옆 열로 날짜가 바뀌고, data-resize-handle 요소를 끌면 끝만 바뀐다.
 * 끄는 동안의 미리보기는 이 훅의 상태이고, 놓을 때 한 번만 onDrop({ startAt, endAt }) 을 부른다.
 * Esc 는 취소. 끌기 뒤에 따라오는 클릭은 삼켜 수정 팝업이 열리지 않게 한다.
 *
 * @returns {{ preview: ({ startAt: string, endAt: string, offsetX: number } | null), handlers: object }}
 */
const useTimedEventDrag = ({ event, isDraggable, dayIndex, timeRange, onDrop }) => {
  const dragRef = useRef(null);
  const isClickSuppressedRef = useRef(false);
  const [preview, setPreview] = useState(null);

  const reset = useCallback(() => {
    dragRef.current = null;
    setPreview(null);
  }, []);

  const isPreviewing = !!preview;

  // 끄는 도중 원격 변경으로 끌 수 없게 되면 끌기를 버린다(저장하지 않고 미리보기도 지운다)
  useEffect(() => {
    if (!isDraggable) {
      reset();
    }
  }, [isDraggable, reset]);

  useEffect(() => {
    if (!isPreviewing) {
      return undefined;
    }

    const handleKeyDown = (keyEvent) => {
      if (keyEvent.key === 'Escape' && dragRef.current) {
        dragRef.current = { ...dragRef.current, isCancelled: true, preview: null };
        setPreview(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewing]);

  const handlePointerDown = useCallback(
    (pointerEvent) => {
      isClickSuppressedRef.current = false;

      if (!isDraggable || pointerEvent.button !== 0) {
        return;
      }

      const { currentTarget } = pointerEvent;
      const column = currentTarget.parentElement;
      const scroller = currentTarget.closest('[data-time-scroll]');

      dragRef.current = {
        pointerId: pointerEvent.pointerId,
        mode: pointerEvent.target.closest('[data-resize-handle]') ? 'resize' : 'move',
        originX: pointerEvent.clientX,
        originY: pointerEvent.clientY,
        scroller,
        originScrollTop: scroller ? scroller.scrollTop : 0,
        columnWidth: column ? column.getBoundingClientRect().width : 0,
        isDragging: false,
        isCancelled: false,
        preview: null,
      };
    },
    [isDraggable],
  );

  const handlePointerMove = useCallback(
    (pointerEvent) => {
      const drag = dragRef.current;

      if (!drag || drag.isCancelled || pointerEvent.pointerId !== drag.pointerId) {
        return;
      }

      const dx = pointerEvent.clientX - drag.originX;
      // 끄는 동안 시간 칸을 스크롤한 만큼도 세로 이동으로 친다
      const scrolled = drag.scroller ? drag.scroller.scrollTop - drag.originScrollTop : 0;
      const dy = pointerEvent.clientY - drag.originY + scrolled;

      if (!drag.isDragging && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
        return;
      }

      // 포인터는 끌기가 시작될 때 잡는다. 누르자마자 잡으면 클릭이 이 블록으로 가서
      // 안쪽 수정 팝업 트리거에 닿지 않는다
      if (!drag.isDragging && pointerEvent.currentTarget.setPointerCapture) {
        pointerEvent.currentTarget.setPointerCapture(drag.pointerId);
      }

      const minuteDelta = (dy / HOUR_HEIGHT_PX) * MINUTES_PER_HOUR;

      // 보이는 주 밖으로는 옮기지 않는다
      const dayDelta =
        drag.mode === 'move' && drag.columnWidth > 0
          ? clamp(Math.round(dx / drag.columnWidth), -dayIndex, LAST_DAY_INDEX - dayIndex)
          : 0;

      const next =
        drag.mode === 'move'
          ? moveTimedEvent(event, { dayDelta, minuteDelta }, timeRange)
          : resizeTimedEvent(event, minuteDelta, timeRange);

      const nextPreview = next && { ...next, offsetX: dayDelta * drag.columnWidth };

      dragRef.current = { ...drag, isDragging: true, preview: nextPreview };
      setPreview(nextPreview);
    },
    [event, dayIndex, timeRange],
  );

  const handlePointerUp = useCallback(
    (pointerEvent) => {
      const drag = dragRef.current;

      if (!drag || pointerEvent.pointerId !== drag.pointerId) {
        return;
      }

      if (drag.isDragging || drag.isCancelled) {
        isClickSuppressedRef.current = true;
      }

      if (
        drag.isDragging &&
        !drag.isCancelled &&
        drag.preview &&
        !isSameRange(drag.preview, event)
      ) {
        onDrop({ startAt: drag.preview.startAt, endAt: drag.preview.endAt });
      }

      reset();
    },
    [event, onDrop, reset],
  );

  // 캡처 단계에서 막아야 안쪽 수정 팝업 트리거의 클릭까지 가지 않는다
  const handleClickCapture = useCallback((clickEvent) => {
    if (isClickSuppressedRef.current) {
      isClickSuppressedRef.current = false;
      clickEvent.stopPropagation();
      clickEvent.preventDefault();
    }
  }, []);

  return {
    preview,
    handlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: reset,
      onClickCapture: handleClickCapture,
    },
  };
};

export default useTimedEventDrag;
