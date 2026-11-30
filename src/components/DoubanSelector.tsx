/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React from 'react';
import { useGlassDragSwitch } from './useGlassDragSwitch';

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
  // 电影的一级选择器选项
  const moviePrimaryOptions: SelectorOption[] = [
    { label: '热门电影', value: '热门' },
    { label: '最新电影', value: '最新' },
    { label: '豆瓣高分', value: '豆瓣高分' },
    { label: '冷门佳片', value: '冷门佳片' },
  ];

  // 电影的二级选择器选项
  const movieSecondaryOptions: SelectorOption[] = [
    { label: '全部', value: '全部' },
    { label: '华语', value: '华语' },
    { label: '欧美', value: '欧美' },
    { label: '韩国', value: '韩国' },
    { label: '日本', value: '日本' },
  ];

  // 电视剧选择器选项
  const tvOptions: SelectorOption[] = [
    { label: '全部', value: 'tv' },
    { label: '国产', value: 'tv_domestic' },
    { label: '欧美', value: 'tv_american' },
    { label: '日本', value: 'tv_japanese' },
    { label: '韩国', value: 'tv_korean' },
    { label: '动漫', value: 'tv_animation' },
    { label: '纪录片', value: 'tv_documentary' },
  ];

  // 综艺选择器选项
  const showOptions: SelectorOption[] = [
    { label: '全部', value: 'show' },
    { label: '国内', value: 'show_domestic' },
    { label: '国外', value: 'show_foreign' },
  ];

  return (
    <div className='space-y-4 sm:space-y-6'>
      {/* 电影类型 - 显示两级选择器 */}
      {type === 'movie' && (
        <div className='space-y-3 sm:space-y-4'>
          {/* 一级选择器 */}
          <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
            <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
              分类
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
              地区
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
            类型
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
            类型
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
