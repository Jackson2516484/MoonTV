/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { Clover, Film, Home, Radio, Search, Star, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface MobileBottomNavProps {
  /**
   * 主动指定当前激活的路径。当未提供时，自动使用 usePathname() 获取的路径。
   */
  activePath?: string;
}

const MobileBottomNav = ({ activePath }: MobileBottomNavProps) => {
  const { t } = useLanguage();
  const pathname = usePathname();

  // 当前激活路径：优先使用传入的 activePath，否则回退到浏览器地址
  const currentActive = activePath ?? pathname;

  const [navItems, setNavItems] = useState([
    { icon: Home, labelKey: 'home', href: '/' },
    { icon: Search, labelKey: 'search', href: '/search' },
    {
      icon: Film,
      labelKey: 'movie',
      href: '/douban?type=movie',
    },
    {
      icon: Tv,
      labelKey: 'tv',
      href: '/douban?type=tv',
    },
    {
      icon: Clover,
      labelKey: 'show',
      href: '/douban?type=show',
    },
    {
      icon: Radio,
      labelKey: 'live',
      href: '/live',
    },
  ]);

  useEffect(() => {
    const runtimeConfig = (window as any).RUNTIME_CONFIG;
    if (runtimeConfig?.CUSTOM_CATEGORIES?.length > 0) {
      setNavItems((prevItems) =>
        prevItems.some((i) => i.labelKey === 'custom')
          ? prevItems
          : [
              ...prevItems,
              {
                icon: Star,
                labelKey: 'custom',
                href: '/douban?type=custom',
              },
            ]
      );
    }
  }, []);

  const isActive = (href: string) => {
    const typeMatch = href.match(/type=([^&]+)/)?.[1];

    // 解码URL以进行正确的比较
    const decodedActive = decodeURIComponent(currentActive);
    const decodedItemHref = decodeURIComponent(href);

    return (
      decodedActive === decodedItemHref ||
      (decodedActive.startsWith('/douban') &&
        decodedActive.includes(`type=${typeMatch}`))
    );
  };

  // 流式玻璃滑块：量出当前激活项的位置/宽度，滑块用弹簧曲线“流”过去，
  // 和分类切换的 glass-indicator 是同一套玻璃、同一条曲线。
  // 横竖屏 / 字体加载后宽度会变，必须跟着重算，否则滑块停在旧位置。
  const navRef = useRef<HTMLUListElement>(null);
  const itemRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({ left: 0, width: 0 });

  const activeIndex = navItems.findIndex((item) => isActive(item.href));

  useEffect(() => {
    const update = () => {
      const el = activeIndex >= 0 ? itemRefs.current[activeIndex] : null;
      const container = navRef.current;
      if (!el || !container) return;
      const r = el.getBoundingClientRect();
      const c = container.getBoundingClientRect();
      if (r.width > 0) {
        setIndicatorStyle({ left: r.left - c.left, width: r.width });
      }
    };
    const t = setTimeout(update, 0);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    document.fonts?.ready.then(update).catch(() => {});
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [activeIndex, navItems.length]);

  return (
    <nav
      aria-label='主导航'
      className='glass-bottom-nav liquid-glass liquid-glass-pill lg:hidden'
    >
      {/* 旧版每项固定 20vw、7 项共 140vw，最后一项要横滑才看得到，
          也没有任何“还有更多”的提示。改成 flex:1 均分，全部常驻可见。 */}
      <ul ref={navRef}>
        {indicatorStyle.width > 0 && (
          <div
            className='nav-indicator'
            aria-hidden='true'
            style={{
              left: `${indicatorStyle.left}px`,
              width: `${indicatorStyle.width}px`,
            }}
          />
        )}
        {navItems.map((item: any, index: number) => {
          const active = isActive(item.href);
          return (
            <li
              key={item.href}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
            >
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`nav-item flex flex-col items-center justify-center w-full gap-0.5 text-xs ${
                  active ? 'nav-item--active' : ''
                }`}
              >
                <item.icon
                  className={`h-6 w-6 shrink-0 ${
                    active
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-gray-500 dark:text-gray-400'
                  }`}
                />
                <span
                  className={`nav-label ${
                    active
                      ? 'text-green-600 dark:text-green-400 font-medium'
                      : 'text-gray-600 dark:text-gray-300'
                  }`}
                >
                  {t(item.labelKey)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};

export default MobileBottomNav;
