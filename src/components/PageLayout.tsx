'use client';

import { Suspense } from 'react';
import DesktopHeader from '@/components/DesktopHeader';
import MobileHeader from '@/components/MobileHeader';
import MobileBottomNav from '@/components/MobileBottomNav';
import Sidebar from '@/components/Sidebar';
import BackButtonHandler from '@/components/BackButtonHandler';

interface PageLayoutProps {
  children: React.ReactNode;
  activePath?: string;
  className?: string;
}

export default function PageLayout({
  children,
  activePath,
  className = '',
}: PageLayoutProps) {
  return (
    <div className='flex min-h-screen relative overflow-x-clip'>
      <BackButtonHandler />

      <Suspense fallback={<div className="hidden lg:block w-64" />}>
        <Sidebar activePath={activePath} />
      </Suspense>

      <div className='flex-1 flex flex-col min-w-0 relative'>
        <MobileHeader />
        <DesktopHeader />

        {/* 内容区域：顶部/底部留白由 liquid-glass.css 的 .moontv-main 统一管，
            桌面端不再顶着 64px 空白，移动端底部不再被悬浮导航盖住。
            这里不再用 overflow-y-auto 做嵌套滚动：页面用整页滚动，
            豆瓣无限滚动的 IntersectionObserver 和搜索页的返回顶部才能正常工作。 */}
        <main className={`moontv-main flex-1 min-w-0 ${className}`}>
          {children}
        </main>

        <Suspense fallback={<div className="lg:hidden h-14" />}>
          <MobileBottomNav activePath={activePath} />
        </Suspense>
      </div>
    </div>
  );
}
