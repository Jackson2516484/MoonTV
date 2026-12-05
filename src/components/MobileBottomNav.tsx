/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { Clover, Film, Home, Radio, Search, Star, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useGlassDragSwitch } from './useGlassDragSwitch';
import { useScrollNavVisibility } from './useScrollNavVisibility';

interface MobileBottomNavProps {
  /**
   * 主动指定当前激活的路径。当未提供时，自动使用 usePathname() 获取的路径。
   */
  activePath?: string;
}

const MobileBottomNav = ({ activePath }: MobileBottomNavProps) => {
  const { t } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();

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

  const activeIndex = navItems.findIndex((item) => isActive(item.href));

  // 底栏平时不挡画面：滚动时藏起来，手指一停就即时浮现。
  const { idle } = useScrollNavVisibility();

  // iOS 27 滑动式流式玻璃：手指按住底栏滑动，玻璃药丸跟手指走，
  // 松手吸附到最近的分页并切换；轻点仍走原来的链接跳转。
  const {
    containerRef,
    setItemRef,
    indicatorStyle,
    dragging,
    handlers,
  } = useGlassDragSwitch({
    count: navItems.length,
    activeIndex,
    orientation: 'horizontal',
    onSelect: (index) => {
      const href = navItems[index]?.href;
      if (href && !isActive(href)) router.push(href);
    },
  });

  return (
    <nav
      aria-label={t('mainNav')}
      className={`glass-bottom-nav liquid-glass liquid-glass-pill lg:hidden ${
        idle ? '' : 'glass-bottom-nav--hidden'
      }`}
    >
      {/* 旧版每项固定 20vw、7 项共 140vw，最后一项要横滑才看得到，
          也没有任何“还有更多”的提示。改成 flex:1 均分，全部常驻可见。 */}
      <ul
        ref={containerRef as any}
        {...handlers}
        className='glass-drag'
      >
        <div
          className={`nav-indicator ${dragging ? 'nav-indicator--dragging' : ''}`}
          aria-hidden='true'
          style={indicatorStyle}
        />
        {navItems.map((item: any, index: number) => {
          const active = isActive(item.href);
          return (
            <li key={item.href} ref={setItemRef(index) as any}>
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
