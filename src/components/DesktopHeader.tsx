'use client';

import { usePathname } from 'next/navigation';
import { BackButton } from './BackButton';
import { ThemeToggle } from './ThemeToggle';
import UserMenu from './UserMenu';

/* 电脑端顶栏：手机端 MobileHeader 是 lg:hidden，桌面端一直没有返回键、
 * 主题切换和头像，这个顶栏把三样东西补回来。只在 lg+ 显示，sticky
 * 吸顶，滚动时一直能点；所有用 PageLayout 的页面（首页、豆瓣、搜索、
 * 播放、直播、管理）共用这一份。 */
const DesktopHeader = () => {
  const pathname = usePathname();
  const showBackButton = pathname !== '/';

  return (
    <header className='glass-header liquid-glass hidden lg:block sticky top-0 shrink-0'>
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
