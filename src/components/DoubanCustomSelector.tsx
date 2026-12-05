/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React, { useEffect, useRef } from 'react';
import { useGlassDragSwitch } from './useGlassDragSwitch';
import { useLanguage } from '@/contexts/LanguageContext';

interface CustomCategory {
  name: string;
  type: 'movie' | 'tv';
  query: string;
}

interface DoubanCustomSelectorProps {
  customCategories: CustomCategory[];
  primarySelection?: string;
  secondarySelection?: string;
  onPrimaryChange: (value: string) => void;
  onSecondaryChange: (value: string) => void;
}

/* 一行胶囊选择器：iOS 27 滑动式流式玻璃，手指按住滑动，玻璃滑块跟
 * 手指走，松手吸附到最近的选项并切换；轻点仍走原来的按钮点击。 */
const CapsuleRow: React.FC<{
  options: { label: string; value: string }[];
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

const DoubanCustomSelector: React.FC<DoubanCustomSelectorProps> = ({
  customCategories,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
}) => {
  const { t } = useLanguage();
  // 二级选择器滚动容器的ref
  const secondaryScrollContainerRef = useRef<HTMLDivElement>(null);

  // 根据 customCategories 生成一级选择器选项（按 type 分组，电影优先）
  const primaryOptions = React.useMemo(() => {
    const types = Array.from(new Set(customCategories.map((cat) => cat.type)));
    // 确保电影类型排在前面
    const sortedTypes = types.sort((a, b) => {
      if (a === 'movie' && b !== 'movie') return -1;
      if (a !== 'movie' && b === 'movie') return 1;
      return 0;
    });
    return sortedTypes.map((type) => ({
      label: type === 'movie' ? t('movie') : t('tv'),
      value: type,
    }));
  }, [customCategories, t]);

  // 根据选中的一级选项生成二级选择器选项
  const secondaryOptions = React.useMemo(() => {
    if (!primarySelection) return [];
    return customCategories
      .filter((cat) => cat.type === primarySelection)
      .map((cat) => ({
        label: cat.name || cat.query,
        value: cat.query,
      }));
  }, [customCategories, primarySelection]);

  // 处理二级选择器的鼠标滚轮事件（原生 DOM 事件）
  const handleSecondaryWheel = React.useCallback((e: WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const container = secondaryScrollContainerRef.current;
    if (container) {
      const scrollAmount = e.deltaY * 2;
      container.scrollLeft += scrollAmount;
    }
  }, []);

  // 添加二级选择器的鼠标滚轮事件监听器（滚轮事件会从胶囊冒泡到滚动容器）
  useEffect(() => {
    const scrollContainer = secondaryScrollContainerRef.current;
    if (scrollContainer && secondaryOptions.length > 0) {
      scrollContainer.addEventListener('wheel', handleSecondaryWheel, {
        passive: false,
      });
      return () => {
        scrollContainer.removeEventListener('wheel', handleSecondaryWheel);
      };
    }
  }, [handleSecondaryWheel, secondaryOptions]);

  // 如果没有自定义分类，则不渲染任何内容
  if (!customCategories || customCategories.length === 0) {
    return null;
  }

  return (
    <div className='space-y-4 sm:space-y-6'>
      {/* 两级选择器包装 */}
      <div className='space-y-3 sm:space-y-4'>
        {/* 一级选择器 */}
        <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
          <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
            {t('mediaType')}
          </span>
          <div className='overflow-x-auto'>
            <CapsuleRow
              options={primaryOptions}
              activeValue={primarySelection || primaryOptions[0]?.value}
              onChange={onPrimaryChange}
            />
          </div>
        </div>

        {/* 二级选择器 */}
        {secondaryOptions.length > 0 && (
          <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
            <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
              {t('playlist')}
            </span>
            <div ref={secondaryScrollContainerRef} className='overflow-x-auto'>
              <CapsuleRow
                options={secondaryOptions}
                activeValue={secondarySelection || secondaryOptions[0]?.value}
                onChange={onSecondaryChange}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DoubanCustomSelector;
