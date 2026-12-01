/* useGlassDragSwitch — 滑动式流式透明玻璃切换
 *
 * 用法：手指按住切换条（底栏、分类胶囊、选集/换源、侧边栏）横向/竖向
 * 滑动，玻璃指示器跟手指走；松手时吸附到最近的一项并切换。
 * 轻点（移动 < 8px）仍走原来的点击逻辑，不会被误吞。
 * 拖动结束后的那次 click 会被拦截一次，避免“滑到别处却触发了起点”的误跳。
 *
 * 所有切换组件共用这一个 hook，所以滑感、吸附、弹簧曲线全站一致。
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';

export type GlassDragOrientation = 'horizontal' | 'vertical';

interface UseGlassDragSwitchOptions {
  /** 切换项数量 */
  count: number;
  /** 当前激活项下标（-1 表示无激活项） */
  activeIndex: number;
  /** 横向（底栏/胶囊）或竖向（侧边栏） */
  orientation?: GlassDragOrientation;
  /** 松手吸附后切换到该下标（与当前相同则不调用） */
  onSelect: (index: number) => void;
}

const DRAG_THRESHOLD_PX = 8;

export function useGlassDragSwitch({
  count,
  activeIndex,
  orientation = 'horizontal',
  onSelect,
}: UseGlassDragSwitchOptions) {
  const containerRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [indicator, setIndicator] = useState<{ pos: number; size: number }>({
    pos: 0,
    size: 0,
  });
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    startPos: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const posOf = useCallback(
    (clientPos: number, rect: DOMRect, containerRect: DOMRect) =>
      orientation === 'horizontal'
        ? clientPos - containerRect.left
        : clientPos - containerRect.top,
    [orientation]
  );

  const measure = useCallback(
    (index: number) => {
      const el = itemRefs.current[index];
      const container = containerRef.current;
      if (!el || !container || index < 0 || index >= count) return null;
      const r = el.getBoundingClientRect();
      const c = container.getBoundingClientRect();
      if (orientation === 'horizontal') {
        return { pos: r.left - c.left, size: r.width };
      }
      return { pos: r.top - c.top, size: r.height };
    },
    [count, orientation]
  );

  const updateIndicator = useCallback(() => {
    const m = measure(activeIndexRef.current);
    // 位置没变就不 setState，避免无谓重渲染，也防止 ResizeObserver
    // 回调和 setState 之间形成循环。
    if (m) setIndicator((prev) => (prev.pos === m.pos && prev.size === m.size ? prev : m));
  }, [measure]);

  // 激活项 / 数量变化、字体加载、横竖屏：指示器跟着重算位置。
  useEffect(() => {
    const t = setTimeout(updateIndicator, 0);
    return () => clearTimeout(t);
  }, [activeIndex, count, updateIndicator]);

  useEffect(() => {
    window.addEventListener('resize', updateIndicator);
    window.addEventListener('orientationchange', updateIndicator);
    document.fonts?.ready.then(updateIndicator).catch(() => {});
    // 容器本身尺寸变化也要重算：侧边栏折叠/展开只改 aside 宽度，
    // 不触发 window resize，但会改变容器盒，指示器必须跟着量一次，
    // 否则就可能停在旧位置上（看起来像“对不上号”）。
    let ro: ResizeObserver | null = null;
    const container = containerRef.current;
    if (typeof ResizeObserver !== 'undefined' && container) {
      ro = new ResizeObserver(() => updateIndicator());
      ro.observe(container);
    }
    return () => {
      window.removeEventListener('resize', updateIndicator);
      window.removeEventListener('orientationchange', updateIndicator);
      ro?.disconnect();
    };
  }, [updateIndicator]);

  /** 离手指位置最近的一项下标 */
  const indexAt = useCallback(
    (clientPos: number) => {
      const container = containerRef.current;
      if (!container || count === 0) return activeIndexRef.current;
      const c = container.getBoundingClientRect();
      const rel = posOf(clientPos, c, c);
      let best = activeIndexRef.current >= 0 ? activeIndexRef.current : 0;
      let bestDist = Infinity;
      for (let i = 0; i < count; i++) {
        const el = itemRefs.current[i];
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const center =
          orientation === 'horizontal'
            ? r.left - c.left + r.width / 2
            : r.top - c.top + r.height / 2;
        const d = Math.abs(center - rel);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    },
    [count, orientation, posOf]
  );

  const clientPosOf = (e: { clientX: number; clientY: number }) =>
    orientation === 'horizontal' ? e.clientX : e.clientY;

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = { startPos: clientPosOf(e), moved: false };
    // 注意：这里不立即 setPointerCapture，否则轻点时按钮收不到 click。
    // 只有手指真正滑动超过阈值、确认是拖动后，才在 move 里捕获指针。
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pos = clientPosOf(e);
    if (!drag.moved && Math.abs(pos - drag.startPos) < DRAG_THRESHOLD_PX) {
      return;
    }
    if (!drag.moved) {
      drag.moved = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    const container = containerRef.current;
    if (!container) return;
    const c = container.getBoundingClientRect();
    const rel = posOf(pos, c, c);
    const idx = indexAt(pos);
    const m = measure(idx);
    if (!m) return;
    // 拖动中胶囊拉长变大（液态玻璃被手指拉伸的感觉），松手后弹簧收回
    // 原来大小；配合 .glass-indicator--dragging 的 scale，过渡不生硬。
    const stretched = m.size * 1.12;
    const total = orientation === 'horizontal' ? c.width : c.height;
    const clamped = Math.max(0, Math.min(total - stretched, rel - stretched / 2));
    setIndicator({ pos: clamped, size: stretched });
  };

  const endDrag = (e: ReactPointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.moved) return;
    setDragging(false);
    // 拦截拖动结束时紧跟的那次 click，免得点到起点的链接。
    suppressClickRef.current = true;
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    const idx = indexAt(clientPosOf(e));
    if (idx !== activeIndexRef.current) {
      onSelectRef.current(idx);
    } else {
      // 滑回原地：把指示器弹回激活项的位置。
      updateIndicator();
    }
  };

  const onClickCapture = (e: ReactMouseEvent) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const indicatorStyle: CSSProperties =
    orientation === 'horizontal'
      ? {
          left: `${indicator.pos}px`,
          width: `${indicator.size}px`,
          transition: dragging ? 'none' : undefined,
        }
      : {
          top: `${indicator.pos}px`,
          height: `${indicator.size}px`,
          transition: dragging ? 'none' : undefined,
        };

  const setItemRef =
    (index: number) =>
    (el: HTMLElement | null) => {
      itemRefs.current[index] = el;
    };

  return {
    containerRef,
    setItemRef,
    indicatorStyle,
    dragging,
    // 父组件在布局变化（例如侧边栏折叠/展开）后可以主动重算一次，
    // 不用等窗口 resize 或激活项变化。
    refresh: updateIndicator,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onClickCapture,
    },
  };
}
