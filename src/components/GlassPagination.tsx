'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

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
  nextLabel = '加载更多',
  maxPages,
  reachedLimit = false,
}: GlassPaginationProps) {
  const pageNo = currentPage + 1;
  return (
    <div className='flex flex-col items-center gap-3 py-6'>
      <p className='text-xs text-gray-500 dark:text-gray-400' aria-live='polite'>
        第 {pageNo} 页
        {typeof totalLoaded === 'number' ? ` · 已加载 ${totalLoaded} 条` : ''}
        {reachedLimit && maxPages
          ? ` · 已到 ${maxPages} 页上限`
          : !hasMore && totalLoaded
            ? ' · 已加载全部'
            : ''}
      </p>
      <div className='glass-tabs liquid-glass flex items-center gap-1'>
        <button
          type='button'
          onClick={onPrev}
          disabled={currentPage === 0 || loading}
          aria-label='上一页'
          className='glass-page-chip flex items-center gap-1 disabled:opacity-40 disabled:pointer-events-none'
        >
          <ChevronLeft className='h-4 w-4' />
          上一页
        </button>
        <span
          aria-current='page'
          className='glass-page-chip glass-page-chip--active'
        >
          {pageNo}
        </span>
        <button
          type='button'
          onClick={onNext}
          disabled={!hasMore || loading}
          aria-label={
            reachedLimit && maxPages
              ? `已到 ${maxPages} 页上限`
              : hasMore
                ? nextLabel
                : '已加载全部'
          }
          className='glass-page-chip flex items-center gap-1 disabled:opacity-40 disabled:pointer-events-none'
        >
          {loading ? '加载中…' : reachedLimit && maxPages ? `已到 ${maxPages} 页上限` : nextLabel}
          <ChevronRight className='h-4 w-4' />
        </button>
      </div>
      {pageSize > 0 && (
        <p className='text-[11px] text-gray-400 dark:text-gray-500'>
          {reachedLimit && maxPages
            ? `每页 ${pageSize} 条 · 最多加载 ${maxPages} 页，共 ${maxPages * pageSize} 条`
            : hasMore
              ? `每页 ${pageSize} 条 · 下滑自动加载，也可点“下一页”`
              : `每页 ${pageSize} 条`}
        </p>
      )}
    </div>
  );
}
