/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React from 'react';
import { useGlassDragSwitch } from './useGlassDragSwitch';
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

/* 一行胶囊选择器：iOS 27 滑动式流式玻璃，手指按住滑动，玻璃滑块跟
 * 手指走，松手吸附到最近的选项并切换；轻点仍走原来的按钮点击。 */
const CapsuleRow: React.FC<{
  options: SelectorOption[];
  activeValue: string | undefined;
  onChange: (value: string) => void;
}> = ({ options, activeValue, onChange }) => {
  const activeIndex = options.findIndex((opt) => opt.value === activeValue);
  const { containerRef, setItemRef, indicatorStyle, dragging, handlers } =
    useGlassDragSwitch({
      count: options.length,
      activeIndex,
      orientation: 'horizontal',
      onSelect: (index) => {
        const value = options[index]?.value;
        if (value !== undefined && value !== activeValue) onChange(value);
      },
    });

  return (
    <div
      ref={containerRef as any}
      {...handlers}
      className='glass-tabs glass-drag liquid-glass relative inline-flex rounded-full p-0.5 sm:p-1'
    >
      {/* 滑动的玻璃背景指示器 */}
      <div className={`glass-indicator ${dragging ? 'glass-indicator--dragging' : ''}`} style={indicatorStyle} />

      {options.map((option, index) => {
        const isActive = activeValue === option.value;
        return (
          <button
            key={option.value}
            ref={setItemRef(index) as any}
            onClick={() => onChange(option.value)}
            className={`relative z-10 px-2 py-1 sm:px-4 sm:py-2 text-xs sm:text-sm font-medium rounded-full transition-all duration-200 whitespace-nowrap ${
              isActive
                ? 'text-gray-900 dark:text-gray-100 cursor-default'
                : 'text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100 cursor-pointer'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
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
            <div className='overflow-x-auto'>
              <CapsuleRow
                options={moviePrimaryOptions}
                activeValue={primarySelection || moviePrimaryOptions[0].value}
                onChange={onPrimaryChange}
              />
            </div>
          </div>

          {/* 二级选择器 */}
          <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
            <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
              {t('region')}
            </span>
            <div className='overflow-x-auto'>
              <CapsuleRow
                options={movieSecondaryOptions}
                activeValue={
                  secondarySelection || movieSecondaryOptions[0].value
                }
                onChange={onSecondaryChange}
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
          <div className='overflow-x-auto'>
            <CapsuleRow
              options={tvOptions}
              activeValue={secondarySelection || tvOptions[0].value}
              onChange={onSecondaryChange}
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
          <div className='overflow-x-auto'>
            <CapsuleRow
              options={showOptions}
              activeValue={secondarySelection || showOptions[0].value}
              onChange={onSecondaryChange}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default DoubanSelector;
