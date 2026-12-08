/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { Clover, Film, Home, Radio, Search, Star, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GlassLens } from '@/components/liquid-glass';
import { useLanguage } from '@/contexts/LanguageContext';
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
  const activeKey = activeIndex >= 0 ? navItems[activeIndex].href : null;

  // 底栏平时不挡画面：滚动时藏起来，手指一停就即时浮现。
  const { idle } = useScrollNavVisibility();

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
        role='tablist'
        aria-label={t('mainNav')}
        data-glass-host
        className='relative isolate'
      >
        {/* 真玻璃透镜：选中项的玻璃在点击/拖动时滑过去，弯折经过的文字；
            按住拖动松手会点中最近的导航项并跳转。 */}
        <GlassLens value={activeKey} />
        {navItems.map((item: any) => {
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                role='tab'
                aria-selected={active}
                aria-current={active ? 'page' : undefined}
                className={`nav-item flex flex-col items-center justify-center w-full gap-0.5 text-xs ${
                  active
                    ? 'text-green-600 dark:text-green-400 [[data-glass-traveling]_&]:text-gray-500 [[data-glass-traveling]_&]:dark:text-gray-400'
                    : 'text-gray-600 dark:text-gray-300'
                }`}
              >
                {active && (
                  <span
                    data-glass-highlight
                    aria-hidden='true'
                    className='absolute inset-0 rounded-full border border-white/40 bg-white/30 shadow-[0_4px_16px_rgba(46,80,32,0.14)] backdrop-blur-[9px] [[data-glass-moving]_&]:opacity-0 dark:border-white/20 dark:bg-white/15'
                  />
                )}
                <item.icon className='relative z-20 h-6 w-6 shrink-0' />
                <span
                  className={`nav-label relative z-20 ${
                    active ? 'font-medium' : ''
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
