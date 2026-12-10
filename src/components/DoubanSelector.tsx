/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React from 'react';

import { GlassTabs } from '@/components/liquid-glass';
import { useLanguage } from '@/contexts/LanguageContext';

interface SelectorOption {
  label: string;
  value: string;
}

interface DoubanSelectorProps {
  type: 'movie' | 'tv' | 'show';
  primarySelection?: string;
  secondarySelection?: string;
  onPrimaryChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
}

/* 一行胶囊选择器：选项在一条线上放得下，用 GlassTabs 的 traveling lens，
 * 选中项以一块折射玻璃滑过去；轻点切换。 */
const CapsuleRow: React.FC<{
  options: SelectorOption[];
  activeValue: string | undefined;
  onChange: (value: string) => void;
  ariaLabel: string;
}> = ({ options, activeValue, onChange, ariaLabel }) => {
  return (
    <GlassTabs
      aria-label={ariaLabel}
      size='md'
      className='w-max shrink-0'
      value={activeValue ?? null}
      onValueChange={(value) => {
        if (value !== activeValue) onChange(value);
      }}
      options={options.map((opt) => ({ value: opt.value, label: opt.label }))}
    />
  );
};

const DoubanSelector: React.FC<DoubanSelectorProps> = ({
  type,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
}) => {
  const { t } = useLanguage();

  // 电影的一级选择器选项
  const moviePrimaryOptions: SelectorOption[] = [
    { label: t('popularMovies'), value: '热门' },
    { label: t('latestMovies'), value: '最新' },
    { label: t('doubanTopRated'), value: '豆瓣高分' },
    { label: t('hiddenGems'), value: '冷门佳片' },
  ];

  // 电影的二级选择器选项
  const movieSecondaryOptions: SelectorOption[] = [
    { label: t('all'), value: '全部' },
    { label: t('chinese'), value: '华语' },
    { label: t('western'), value: '欧美' },
    { label: t('korean'), value: '韩国' },
    { label: t('japanese'), value: '日本' },
  ];

  // 电视剧选择器选项
  const tvOptions: SelectorOption[] = [
    { label: t('all'), value: 'tv' },
    { label: t('domesticTv'), value: 'tv_domestic' },
    { label: t('western'), value: 'tv_american' },
    { label: t('japanese'), value: 'tv_japanese' },
    { label: t('korean'), value: 'tv_korean' },
    { label: t('animation'), value: 'tv_animation' },
    { label: t('documentary'), value: 'tv_documentary' },
  ];

  // 综艺选择器选项
  const showOptions: SelectorOption[] = [
    { label: t('all'), value: 'show' },
    { label: t('domestic'), value: 'show_domestic' },
    { label: t('foreign'), value: 'show_foreign' },
  ];

  return (
    <div className='space-y-4 sm:space-y-6'>
      {/* 电影类型 - 显示两级选择器 */}
      {type === 'movie' && (
        <div className='space-y-3 sm:space-y-4'>
          {/* 一级选择器 */}
          <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
            <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
              {t('category')}
            </span>
            <div className='w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide scroll-smooth [touch-action:pan-x_pan-y] [overscroll-behavior-x:contain]'>
              <CapsuleRow
                options={moviePrimaryOptions}
                activeValue={primarySelection || moviePrimaryOptions[0].value}
                onChange={onPrimaryChange}
                ariaLabel={t('category')}
              />
            </div>
          </div>

          {/* 二级选择器 */}
          <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
            <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
              {t('region')}
            </span>
            <div className='w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide scroll-smooth [touch-action:pan-x_pan-y] [overscroll-behavior-x:contain]'>
              <CapsuleRow
                options={movieSecondaryOptions}
                activeValue={
                  secondarySelection || movieSecondaryOptions[0].value
                }
                onChange={onSecondaryChange}
                ariaLabel={t('region')}
              />
            </div>
          </div>
        </div>
      )}

      {/* 电视剧类型 - 只显示一级选择器 */}
      {type === 'tv' && (
        <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
          <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
            {t('mediaType')}
          </span>
          <div className='w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide scroll-smooth [touch-action:pan-x_pan-y] [overscroll-behavior-x:contain]'>
            <CapsuleRow
              options={tvOptions}
              activeValue={secondarySelection || tvOptions[0].value}
              onChange={onSecondaryChange}
              ariaLabel={t('mediaType')}
            />
          </div>
        </div>
      )}

      {/* 综艺类型 - 只显示一级选择器 */}
      {type === 'show' && (
        <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
          <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
            {t('mediaType')}
          </span>
          <div className='w-full min-w-0 max-w-full overflow-x-auto scrollbar-hide scroll-smooth [touch-action:pan-x_pan-y] [overscroll-behavior-x:contain]'>
            <CapsuleRow
              options={showOptions}
              activeValue={secondarySelection || showOptions[0].value}
              onChange={onSecondaryChange}
              ariaLabel={t('mediaType')}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default DoubanSelector;
