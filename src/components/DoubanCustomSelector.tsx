/* eslint-disable react-hooks/exhaustive-deps */

'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { GlassTabs } from '@/components/liquid-glass';
import { GlassSelect } from '@/components/liquid-glass/glass-select';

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

const DoubanCustomSelector: React.FC<DoubanCustomSelectorProps> = ({
  customCategories,
  primarySelection,
  secondarySelection,
  onPrimaryChange,
  onSecondaryChange,
}) => {
  const { t } = useLanguage();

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

  // 如果没有自定义分类，则不渲染任何内容
  if (!customCategories || customCategories.length === 0) {
    return null;
  }

  return (
    <div className='space-y-4 sm:space-y-6'>
      {/* 两级选择器包装 */}
      <div className='space-y-3 sm:space-y-4'>
        {/* 一级选择器：电影 / 电视剧，只有两个选项，用 Tabs */}
        <div className='flex flex-col sm:flex-row sm:items-center gap-2'>
          <span className='text-xs sm:text-sm font-medium text-gray-600 dark:text-gray-400 min-w-[48px]'>
            {t('mediaType')}
          </span>
          <GlassTabs
            aria-label={t('mediaType')}
            size='md'
            value={primarySelection || primaryOptions[0]?.value || ''}
            onValueChange={onPrimaryChange}
            options={primaryOptions}
          />
        </div>

        {/* 二级选择器：分类列表较长，用 Select */}
        {secondaryOptions.length > 0 && (
          <GlassSelect
            label={t('playlist')}
            value={secondarySelection || secondaryOptions[0]?.value || null}
            onValueChange={(v) => {
              if (v) onSecondaryChange(v);
            }}
            options={secondaryOptions}
          />
        )}
      </div>
    </div>
  );
};

export default DoubanCustomSelector;
