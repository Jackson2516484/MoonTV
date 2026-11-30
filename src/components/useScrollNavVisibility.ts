/* useScrollNavVisibility — 顶栏 / 底栏随滚动显隐
 *
 * 规则（按用户要求）：
 * - 顶栏：手指向上划（内容往上走）时消失；停下不动也消失；
 *   向下划（内容往回走）时出现；回到页面顶部时常显。
 *   这样平时看片不挡画面，想返回 / 换主题时往下一划就出来。
 * - 底栏：滚动过程中隐藏，手指一停就即时浮现。
 *
 * 两个组件共用这一个 hook，所以“停”的判定（120ms 无滚动事件）
 * 全站一致。滚动监听是 passive 的，不阻塞滚动本身。
 */

import { useEffect, useState } from 'react';

export interface ScrollNavVisibility {
  /** 页面在顶部（scrollY < 8） */
  atTop: boolean;
  /** 正在向下划（内容往回走） */
  scrollingDown: boolean;
  /** 120ms 内没有滚动事件：界面停住了 */
  idle: boolean;
}

const IDLE_DELAY_MS = 120;
const TOP_THRESHOLD_PX = 8;
const DIRECTION_THRESHOLD_PX = 2;

export function useScrollNavVisibility(): ScrollNavVisibility {
  const [state, setState] = useState<ScrollNavVisibility>({
    atTop: true,
    scrollingDown: false,
    idle: true,
  });

  useEffect(() => {
    let lastY = window.scrollY;
    let idleTimer: number | undefined;

    const markIdle = () => {
      setState((prev) =>
        prev.idle && !prev.scrollingDown
          ? prev
          : { ...prev, scrollingDown: false, idle: true }
      );
    };

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(markIdle, IDLE_DELAY_MS);
      if (Math.abs(dy) < DIRECTION_THRESHOLD_PX) return;
      // dy > 0：手指向上划，内容往上走；dy < 0：手指向下划，内容往回走。
      setState({ atTop: y < TOP_THRESHOLD_PX, scrollingDown: dy < 0, idle: false });
    };

    const onScrollEnd = () => {
      window.clearTimeout(idleTimer);
      markIdle();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('scrollend', onScrollEnd);
    return () => {
      window.clearTimeout(idleTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scrollend', onScrollEnd);
    };
  }, []);

  return state;
}
