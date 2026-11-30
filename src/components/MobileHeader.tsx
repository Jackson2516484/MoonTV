'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BackButton } from './BackButton';
import { useSite } from './SiteProvider';
import { useScrollNavVisibility } from './useScrollNavVisibility';
import { ThemeToggle } from './ThemeToggle';
import UserMenu from './UserMenu';

const MobileHeader = () => {
  const { siteName } = useSite();
  const pathname = usePathname();
  const showBackButton = pathname !== '/';
  // 顶栏平时藏起来不挡画面：向上划 / 停住时消失，向下划时出现，顶部常显。
  const { atTop, scrollingDown } = useScrollNavVisibility();
  const hidden = !atTop && !scrollingDown;

  return (
    <header
      className={`glass-header liquid-glass lg:hidden fixed top-0 left-0 right-0 ${
        hidden ? 'glass-header--hidden' : ''
      }`}
    >
      {/* grid 三栏：返回 | 居中 Logo（可截断）| 主题+用户，
          不再用绝对定位居中，避免窄屏 / 横屏时 Logo 被两侧按钮盖住 */}
      <div className='header-inner'>
        <div className='flex items-center gap-2 min-w-0 justify-start'>
          {showBackButton && <BackButton />}
        </div>

        <div className='flex justify-center min-w-0'>
          <Link
            href='/'
            className='header-logo text-2xl font-black text-green-600 tracking-tighter hover:opacity-80 transition-opacity drop-shadow-sm'
          >
            {siteName}
          </Link>
        </div>

        <div className='flex items-center justify-end gap-2 min-w-0'>
          <ThemeToggle />
          <UserMenu />
        </div>
      </div>
    </header>
  );
};

export default MobileHeader;
