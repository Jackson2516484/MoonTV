'use client';

import { usePathname } from 'next/navigation';
import { BackButton } from './BackButton';
import { useScrollNavVisibility } from './useScrollNavVisibility';
import { ThemeToggle } from './ThemeToggle';
import UserMenu from './UserMenu';

/* 电脑端顶栏：手机端 MobileHeader 是 lg:hidden，桌面端一直没有返回键、
 * 主题切换和头像，这个顶栏把三样东西补回来。只在 lg+ 显示，所有用
 * PageLayout 的页面（首页、豆瓣、搜索、播放、直播、管理）共用这一份。
 *
 * 显隐和手机顶栏同一套规则：向上划 / 停住时收起，向下划时出现，
 * 顶部常显。它是 sticky（在文档流里），收起时必须把高度也收到 0，
 * 否则会在顶部留一条 64px 的空白带；fixed 的手机顶栏没有这个问题。
 * 收起时才加 overflow: hidden（把内容裁掉），平时不加，不然会把
 * 头像的下拉菜单也裁掉。 */
const DesktopHeader = () => {
  const pathname = usePathname();
  const showBackButton = pathname !== '/';
  const { atTop, scrollingDown } = useScrollNavVisibility();
  const hidden = !atTop && !scrollingDown;

  return (
    <header
      className={`glass-header liquid-glass desktop-header hidden lg:block sticky top-0 shrink-0 ${
        hidden ? 'desktop-header--hidden' : ''
      }`}
    >
      <div className='flex h-full items-center justify-between'>
        <div className='flex items-center gap-2 min-w-0'>
          {showBackButton && <BackButton />}
        </div>

        <div className='flex items-center gap-2 min-w-0'>
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
};

export default DesktopHeader;
