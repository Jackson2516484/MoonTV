/* eslint-disable react-hooks/exhaustive-deps */

import React from 'react';
import { useGlassDragSwitch } from './useGlassDragSwitch';
import { useLanguage } from '@/contexts/LanguageContext';

interface CapsuleSwitchProps {
  options: { label: string; value: string }[];
  active: string;
  onChange: (value: string) => void;
  className?: string;
}

const CapsuleSwitch: React.FC<CapsuleSwitchProps> = ({
  options,
  active,
  onChange,
  className,
}) => {
  const { t } = useLanguage();
  const activeIndex = options.findIndex((opt) => opt.value === active);

  // iOS 27 滑动式流式玻璃：手指按住胶囊滑动，玻璃滑块跟手指走，
  // 松手吸附到最近的选项并切换；轻点仍走原来的按钮点击。
  const {
    containerRef,
    setItemRef,
    indicatorStyle,
    dragging,
    handlers,
  } = useGlassDragSwitch({
    count: options.length,
    activeIndex,
    orientation: 'horizontal',
    onSelect: (index) => {
      const value = options[index]?.value;
      if (value !== undefined && value !== active) onChange(value);
    },
  });

  return (
    <div
      ref={containerRef as any}
      {...handlers}
      role='tablist'
      aria-label={t('pageSwitch')}
      className={`glass-tabs glass-drag liquid-glass relative ${className || ''}`}
    >
      {/* 滑动的玻璃背景指示器 */}
      <div className={`glass-indicator ${dragging ? 'glass-indicator--dragging' : ''}`} style={indicatorStyle} />

      {options.map((opt, index) => {
        const isActive = active === opt.value;
        return (
          <button
            key={opt.value}
            role='tab'
            aria-selected={isActive}
            ref={setItemRef(index) as any}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 min-w-16 px-4 py-1 text-xs sm:min-w-20 sm:px-5 sm:py-2 sm:text-sm whitespace-nowrap rounded-full font-medium transition-all duration-200 cursor-pointer ${
              isActive
                ? 'text-gray-900 dark:text-gray-100'
                : 'text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};

export default CapsuleSwitch;
