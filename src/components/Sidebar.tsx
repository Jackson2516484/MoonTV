/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { Clover, Film, Home, Menu, Radio, Search, Star, Tv } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';

import { useSite } from './SiteProvider';
import { GlassButton, GlassLens } from '@/components/liquid-glass';
import { useLanguage } from '@/contexts/LanguageContext';

interface SidebarContextType {
  isCollapsed: boolean;
}

const SidebarContext = createContext<SidebarContextType>({
  isCollapsed: false,
});

export const useSidebar = () => useContext(SidebarContext);

// 可替换为你自己的 logo 图片
const Logo = () => {
  const { siteName } = useSite();
  return (
    <Link
      href='/'
      className='flex items-center justify-center h-16 select-none hover:opacity-80 transition-opacity duration-200'
    >
      <span className='text-2xl font-bold text-green-600 tracking-tight'>
        {siteName}
      </span>
    </Link>
  );
};

interface SidebarProps {
  onToggle?: (collapsed: boolean) => void;
  activePath?: string;
}

// 在浏览器环境下通过全局变量缓存折叠状态，避免组件重新挂载时出现初始值闪烁
declare global {
  interface Window {
    __sidebarCollapsed?: boolean;
  }
}

const Sidebar = ({ onToggle, activePath = '/' }: SidebarProps) => {
  const { t } = useLanguage();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // 若同一次 SPA 会话中已经读取过折叠状态，则直接复用，避免闪烁
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (
      typeof window !== 'undefined' &&
      typeof window.__sidebarCollapsed === 'boolean'
    ) {
      return window.__sidebarCollapsed;
    }
    return false; // 默认展开
  });

  // 首次挂载时读取 localStorage，以便刷新后仍保持上次的折叠状态
  useLayoutEffect(() => {
    const saved = localStorage.getItem('sidebarCollapsed');
    if (saved !== null) {
      const val = JSON.parse(saved);
      setIsCollapsed(val);
      window.__sidebarCollapsed = val;
    }
  }, []);

  // 当折叠状态变化时，同步到 <html> data 属性，供首屏 CSS 使用
  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      if (isCollapsed) {
        document.documentElement.dataset.sidebarCollapsed = 'true';
      } else {
        delete document.documentElement.dataset.sidebarCollapsed;
      }
    }
  }, [isCollapsed]);

  const [active, setActive] = useState(activePath);

  useEffect(() => {
    // 优先使用传入的 activePath
    if (activePath) {
      setActive(activePath);
    } else {
      // 否则使用当前路径
      const getCurrentFullPath = () => {
        const queryString = searchParams.toString();
        return queryString ? `${pathname}?${queryString}` : pathname;
      };
      const fullPath = getCurrentFullPath();
      setActive(fullPath);
    }
  }, [activePath, pathname, searchParams]);

  const handleToggle = useCallback(() => {
    const newState = !isCollapsed;
    setIsCollapsed(newState);
    localStorage.setItem('sidebarCollapsed', JSON.stringify(newState));
    if (typeof window !== 'undefined') {
      window.__sidebarCollapsed = newState;
    }
    onToggle?.(newState);
  }, [isCollapsed, onToggle]);

  const handleSearchClick = useCallback(() => {
    router.push('/search');
  }, [router]);

  const contextValue = {
    isCollapsed,
  };

  const [menuItems, setMenuItems] = useState([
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
      setMenuItems((prevItems) => [
        ...prevItems,
        {
          icon: Star,
          labelKey: 'custom',
          href: '/douban?type=custom',
        },
      ]);
    }
  }, []);

  // iOS 27 滑动式流式玻璃（竖向）：手指按住侧边栏上下滑动，玻璃滑块跟
  // 手指走，松手吸附到最近的分页并切换；轻点仍走原来的链接跳转。
  const allNavItems = [
    { href: '/' },
    { href: '/search' },
    ...menuItems,
  ];
  const sidebarActiveIndex = (() => {
    const decodedActive = decodeURIComponent(active);
    const idx = allNavItems.findIndex((item) => {
      const typeMatch = item.href.match(/type=([^&]+)/)?.[1];
      const decodedItemHref = decodeURIComponent(item.href);
      return (
        decodedActive === decodedItemHref ||
        (decodedActive.startsWith('/douban') &&
          typeMatch &&
          decodedActive.includes(`type=${typeMatch}`))
      );
    });
    return idx;
  })();
  const sidebarActiveKey =
    sidebarActiveIndex >= 0 ? allNavItems[sidebarActiveIndex].href : null;

  return (
    <SidebarContext.Provider value={contextValue}>
      {/* 在移动端隐藏侧边栏 */}
      <div className='hidden lg:flex'>
        <aside
          data-sidebar
          data-glass-host
          className={`glass-sidebar liquid-glass fixed top-0 left-0 h-screen transition-all duration-300 overflow-hidden z-10 isolate ${
            isCollapsed ? 'w-16' : 'w-64'
          }`}
        >
          {/* 真玻璃透镜：选中项的玻璃在点击/拖动时滑过去；按住拖动松手会点中最近的导航项并跳转。 */}
          <GlassLens value={sidebarActiveKey} />
          <div className='flex h-full flex-col'>
            {/* 顶部 Logo 区域 */}
            <div className='relative h-16'>
              <div
                className={`absolute inset-0 flex items-center justify-center transition-opacity duration-200 ${
                  isCollapsed ? 'opacity-0' : 'opacity-100'
                }`}
              >
                <div className='w-[calc(100%-4rem)] flex justify-center'>
                  {!isCollapsed && <Logo />}
                </div>
              </div>
              <div
                className={`absolute top-1/2 -translate-y-1/2 z-10 ${
                  isCollapsed ? 'left-1/2 -translate-x-1/2' : 'right-2'
                }`}
              >
                <GlassButton
                  size='sm'
                  icon={<Menu />}
                  aria-label='Toggle sidebar'
                  onClick={handleToggle}
                  className='w-8 !px-0'
                />
              </div>
            </div>

            {/* 首页和搜索导航 */}
            <nav className='px-2 mt-4 space-y-1'>
              <Link
                href='/'
                role='tab'
                aria-selected={active === '/'}
                onClick={() => setActive('/')}
                data-active={active === '/'}
                className={`group relative flex items-center rounded-lg px-2 py-2 pl-4 font-medium transition-colors duration-200 min-h-[40px] ${
                  isCollapsed ? 'w-full max-w-none mx-0' : 'mx-0'
                } gap-3 justify-start ${
                  active === '/'
                    ? 'text-green-700 dark:text-green-400 [[data-glass-traveling]_&]:text-gray-700 [[data-glass-traveling]_&]:dark:text-gray-300'
                    : 'text-gray-700 hover:text-green-600 dark:text-gray-300 dark:hover:text-green-400'
                }`}
              >
                {active === '/' && (
                  <span
                    data-glass-highlight
                    aria-hidden='true'
                    className='absolute inset-0 rounded-full border border-white/40 bg-white/30 shadow-[0_4px_16px_rgba(46,80,32,0.14)] backdrop-blur-[9px] [[data-glass-moving]_&]:opacity-0 dark:border-white/20 dark:bg-white/15'
                  />
                )}
                <div className='relative z-20 w-4 h-4 flex items-center justify-center'>
                  <Home className='h-4 w-4' />
                </div>
                {!isCollapsed && (
                  <span className='relative z-20 whitespace-nowrap transition-opacity duration-200 opacity-100'>
                    {t('home')}
                  </span>
                )}
              </Link>
              <Link
                href='/search'
                role='tab'
                aria-selected={active === '/search'}
                onClick={(e) => {
                  e.preventDefault();
                  handleSearchClick();
                  setActive('/search');
                }}
                data-active={active === '/search'}
                className={`group relative flex items-center rounded-lg px-2 py-2 pl-4 font-medium transition-colors duration-200 min-h-[40px] ${
                  isCollapsed ? 'w-full max-w-none mx-0' : 'mx-0'
                } gap-3 justify-start ${
                  active === '/search'
                    ? 'text-green-700 dark:text-green-400 [[data-glass-traveling]_&]:text-gray-700 [[data-glass-traveling]_&]:dark:text-gray-300'
                    : 'text-gray-700 hover:text-green-600 dark:text-gray-300 dark:hover:text-green-400'
                }`}
              >
                {active === '/search' && (
                  <span
                    data-glass-highlight
                    aria-hidden='true'
                    className='absolute inset-0 rounded-full border border-white/40 bg-white/30 shadow-[0_4px_16px_rgba(46,80,32,0.14)] backdrop-blur-[9px] [[data-glass-moving]_&]:opacity-0 dark:border-white/20 dark:bg-white/15'
                  />
                )}
                <div className='relative z-20 w-4 h-4 flex items-center justify-center'>
                  <Search className='h-4 w-4' />
                </div>
                {!isCollapsed && (
                  <span className='relative z-20 whitespace-nowrap transition-opacity duration-200 opacity-100'>
                    {t('search')}
                  </span>
                )}
              </Link>
            </nav>

            {/* 菜单项 */}
            <div className='flex-1 overflow-y-auto px-2 pt-4'>
              <div className='space-y-1'>
                {menuItems.map((item: any) => {
                  // 检查当前路径是否匹配这个菜单项
                  const typeMatch = item.href.match(/type=([^&]+)/)?.[1];

                  // 解码URL以进行正确的比较
                  const decodedActive = decodeURIComponent(active);
                  const decodedItemHref = decodeURIComponent(item.href);

                  const isActive =
                    decodedActive === decodedItemHref ||
                    (decodedActive.startsWith('/douban') &&
                      decodedActive.includes(`type=${typeMatch}`));
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.labelKey}
                      href={item.href}
                      role='tab'
                      aria-selected={isActive}
                      onClick={() => setActive(item.href)}
                      data-active={isActive}
                      className={`group relative flex items-center rounded-lg px-2 py-2 pl-4 text-sm transition-colors duration-200 min-h-[40px] ${
                        isCollapsed ? 'w-full max-w-none mx-0' : 'mx-0'
                      } gap-3 justify-start ${
                        isActive
                          ? 'text-green-700 dark:text-green-400 [[data-glass-traveling]_&]:text-gray-700 [[data-glass-traveling]_&]:dark:text-gray-300'
                          : 'text-gray-700 hover:text-green-600 dark:text-gray-300 dark:hover:text-green-400'
                      }`}
                    >
                      {isActive && (
                        <span
                          data-glass-highlight
                          aria-hidden='true'
                          className='absolute inset-0 rounded-full border border-white/40 bg-white/30 shadow-[0_4px_16px_rgba(46,80,32,0.14)] backdrop-blur-[9px] [[data-glass-moving]_&]:opacity-0 dark:border-white/20 dark:bg-white/15'
                        />
                      )}
                      <div className='relative z-20 w-4 h-4 flex items-center justify-center'>
                        <Icon className='h-4 w-4' />
                      </div>
                      {!isCollapsed && (
                        <span className='relative z-20 whitespace-nowrap transition-opacity duration-200 opacity-100'>
                          {t(item.labelKey)}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </aside>
        <div
          className={`glass-sidebar-offset transition-all duration-300 sidebar-offset ${
            isCollapsed ? 'w-16' : 'w-64'
          }`}
        ></div>
      </div>
    </SidebarContext.Provider>
  );
};

export default Sidebar;