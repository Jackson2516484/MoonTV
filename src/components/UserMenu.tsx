'use client';

import { Globe, User } from 'lucide-react';
import { useState } from 'react';

import { GlassButton } from '@/components/liquid-glass';
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger,
} from '@/components/liquid-glass/glass-dropdown-menu';
import { VersionDisplay } from '@/components/VersionDisplay';
import { useLanguage } from '@/contexts/LanguageContext';
import LocalSettingsModal from './LocalSettingsModal';

export default function UserMenu() {
  const { t } = useLanguage();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isDonateOpen, setIsDonateOpen] = useState(false);

  return (
    <>
      <LocalSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <GlassDropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <GlassDropdownMenuTrigger asChild>
          <GlassButton
            size='md'
            className='w-10 !px-0'
            icon={<User />}
            aria-label='User'
          />
        </GlassDropdownMenuTrigger>
        <GlassDropdownMenuContent align='end'>
          {/* 设置 -> 语言 / AI 设置 */}
          <GlassDropdownMenuItem onSelect={() => setIsSettingsOpen(true)}>
            <Globe />
            {t('language')}
          </GlassDropdownMenuItem>
          <GlassDropdownMenuSeparator />
          {/* 版本号 -> 捐赠二维码：点开捐赠弹窗时先关菜单，弹窗是顶层 Portal，
              菜单留在顶层会盖在弹窗上面 */}
          <VersionDisplay
            className='flex w-full items-center justify-center gap-2 px-3 py-2 text-[10px] font-mono text-gray-400 dark:text-gray-500 hover:text-green-500 transition-colors cursor-pointer'
            donateOpen={isDonateOpen}
            onDonateOpenChange={(open) => {
              setIsDonateOpen(open);
              if (open) setMenuOpen(false);
            }}
          />
        </GlassDropdownMenuContent>
      </GlassDropdownMenu>
    </>
  );
}
