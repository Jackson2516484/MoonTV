'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { useLanguage } from '@/contexts/LanguageContext';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassButtonGroupText,
} from '@/components/liquid-glass';

interface GlassPaginationProps {
  /** 当前页（0 开始），与豆瓣页 / 选集分页保持一致 */
  currentPage: number;
  /** 是否还有下一页 */
  hasMore: boolean;
  /** 是否正在加载下一页 */
  loading?: boolean;
  /** 已加载条数，用于“第 X 页 · 已加载 N 条” */
  totalLoaded?: number;
  /** 每页条数 */
  pageSize?: number;
  onNext: () => void;
  onPrev: () => void;
  /** 上一页/下一页之外的文案，默认“加载更多” */
  nextLabel?: string;
  /** 按需加载的页数上限（如 20），到顶后显示上限提示 */
  maxPages?: number;
  /** 是否已到页数上限 */
  reachedLimit?: boolean;
}

/**
 * 流式透明玻璃分页条：上一页 / 页码指示 / 下一页 + 加载更多。
 * 用在无限滚动失效时（哨兵元素不可见、短屏横屏等）的手动兜底，
 * 也让用户随时知道自己在第几页、已经加载了多少条。
 */
export default function GlassPagination({
  currentPage,
  hasMore,
  loading = false,
  totalLoaded,
  pageSize = 25,
  onNext,
  onPrev,
  nextLabel,
  maxPages,
  reachedLimit = false,
}: GlassPaginationProps) {
  const { t } = useLanguage();
  const resolvedNextLabel = nextLabel ?? t('loadMore');
  const pageNo = currentPage + 1;
  return (
    <div className='flex flex-col items-center gap-3 py-6'>
      <p className='text-xs text-gray-500 dark:text-gray-400' aria-live='polite'>
        {t('pageNumber').replace('{page}', String(pageNo))}
        {typeof totalLoaded === 'number' ? ` · ${t('loadedCount').replace('{count}', String(totalLoaded))}` : ''}
        {reachedLimit && maxPages
          ? ` · ${t('pageLimitReached').replace('{max}', String(maxPages))}`
          : !hasMore && totalLoaded
            ? ` · ${t('loadedAll')}`
            : ''}
      </p>
      <GlassButtonGroup aria-label='Pagination'>
        <GlassButtonGroupItem
          onClick={onPrev}
          disabled={currentPage === 0 || loading}
          aria-label={t('prevPage')}
          className='gap-2'
        >
          <ChevronLeft className='h-4 w-4' />
          {t('prevPage')}
        </GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupText aria-current='page'>
          {pageNo}
        </GlassButtonGroupText>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem
          onClick={onNext}
          disabled={!hasMore || loading}
          aria-label={
            reachedLimit && maxPages
              ? t('pageLimitReached').replace('{max}', String(maxPages))
              : hasMore
                ? resolvedNextLabel
                : t('loadedAll')
          }
          className='gap-2'
        >
          {loading ? t('loading') : reachedLimit && maxPages ? t('pageLimitReached').replace('{max}', String(maxPages)) : resolvedNextLabel}
          <ChevronRight className='h-4 w-4' />
        </GlassButtonGroupItem>
      </GlassButtonGroup>
      {pageSize > 0 && (
        <p className='text-[11px] text-gray-400 dark:text-gray-500'>
          {reachedLimit && maxPages
            ? t('perPageLimitInfo')
                .replace('{pageSize}', String(pageSize))
                .replace('{maxPages}', String(maxPages))
                .replace('{total}', String(maxPages * pageSize))
            : hasMore
              ? t('perPageAutoLoad').replace('{pageSize}', String(pageSize))
              : t('perPageCount').replace('{pageSize}', String(pageSize))}
        </p>
      )}
    </div>
  );
}
