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
  // 初始状态必须按真实滚动位置算：从详情页返回时浏览器会恢复滚动位置，
  // 页面一打开就已经划下去了，这时顶栏不能先显示出来等一次滚动事件才藏。
  const [state, setState] = useState<ScrollNavVisibility>(() => ({
    atTop:
      typeof window === 'undefined' ? true : window.scrollY < TOP_THRESHOLD_PX,
    scrollingDown: false,
    idle: true,
  }));

  useEffect(() => {
    let lastY = window.scrollY;
    let idleTimer: number | undefined;
    // 挂载时按当前滚动位置同步一次（恢复滚动位置、刷新后停在半页的情况）。
    setState((prev) => {
      const atTop = window.scrollY < TOP_THRESHOLD_PX;
      if (prev.atTop === atTop) return prev;
      return { ...prev, atTop };
    });

    const markIdle = () => {
      setState((prev) => {
        // 停住时也按真实滚动位置同步 atTop，不然一次慢速滚动后
        // atTop 会一直停在旧值，顶栏就再也不藏了。
        const atTop = window.scrollY < TOP_THRESHOLD_PX;
        if (prev.idle && !prev.scrollingDown && prev.atTop === atTop) return prev;
        return { ...prev, scrollingDown: false, idle: true, atTop };
      });
    };

    const onScroll = () => {
      const y = window.scrollY;
      const dy = y - lastY;
      lastY = y;
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(markIdle, IDLE_DELAY_MS);
      const atTop = y < TOP_THRESHOLD_PX;
      if (Math.abs(dy) < DIRECTION_THRESHOLD_PX) {
        // 小幅滚动（慢速划动、平滑滚动每帧只有 1px）也要同步 atTop：
        // 方向判定可以等大幅滚动，但“在不在顶部”必须实时准，
        // 否则顶栏会一直以为还在顶部、永远不藏。
        setState((prev) => (prev.atTop === atTop ? prev : { ...prev, atTop }));
        return;
      }
      // dy > 0：手指向上划，内容往上走；dy < 0：手指向下划，内容往回走。
      setState({ atTop, scrollingDown: dy < 0, idle: false });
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
