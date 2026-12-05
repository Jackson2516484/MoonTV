'use client';

import { Clock, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useLanguage } from '@/contexts/LanguageContext';

interface SleepTimerModalProps {
  open: boolean;
  onClose: () => void;
  /** 剩余毫秒数；null 表示当前没有定时在跑 */
  remainingMs: number | null;
  /** 开始一个定时（分钟数） */
  onStart: (minutes: number) => void;
  /** 取消当前定时 */
  onCancel: () => void;
}

const ITEM_H = 40;
// 滚轮可见 5 行（200px），上下各留 2 行空白，保证首尾项也能滚到中间
const WHEEL_H = 200;
const WHEEL_PAD = (WHEEL_H - ITEM_H) / 2;

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 滚动钟式滚轮选择器：上下滑动，松手吸附到整格，中间一行高亮。
// 用 CSS scroll-snap 做吸附；滚动停稳后再把值同步出去，避免
// 程序滚动（点选某一项）中途的中间值把状态打乱。
function WheelPicker({
  label,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const settleTimerRef = useRef<number | null>(null);

  // 外部值变化（打开弹窗重置 / 点选某一项）时，把对应项滚到中间
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const target = (value - min) * ITEM_H;
    if (Math.abs(el.scrollTop - target) > 1) {
      el.scrollTo({ top: target, behavior: 'smooth' });
    }
  }, [value, min]);

  // 滚动停稳后清理定时器
  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
      }
    };
  }, []);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    if (settleTimerRef.current !== null) {
      window.clearTimeout(settleTimerRef.current);
    }
    settleTimerRef.current = window.setTimeout(() => {
      const idx = Math.min(
        max - min,
        Math.max(0, Math.round(el.scrollTop / ITEM_H)),
      );
      onChange(min + idx);
    }, 100);
  };

  const items: number[] = [];
  for (let v = min; v <= max; v++) items.push(v);

  return (
    <div className='flex-1 min-w-0'>
      <p className='text-center text-xs text-gray-500 dark:text-gray-400 mb-1'>
        {label}
      </p>
      <div className='relative'>
        <div
          ref={listRef}
          onScroll={handleScroll}
          className='h-[200px] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden'
          style={{ scrollSnapType: 'y mandatory' }}
        >
          <div style={{ height: WHEEL_PAD }} />
          {items.map((v) => (
            <div
              key={v}
              onClick={() => onChange(v)}
              className={`flex items-center justify-center text-lg cursor-pointer select-none ${
                v === value
                  ? 'font-bold text-gray-900 dark:text-white'
                  : 'text-gray-400 dark:text-gray-500'
              }`}
              style={{ height: ITEM_H, scrollSnapAlign: 'center' }}
            >
              {v}
            </div>
          ))}
          <div style={{ height: WHEEL_PAD }} />
        </div>
        {/* 居中高亮行 */}
        <div className='pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-10 rounded-lg border-y border-green-500/40 bg-green-500/5' />
      </div>
    </div>
  );
}

export default function SleepTimerModal({
  open,
  onClose,
  remainingMs,
  onStart,
  onCancel,
}: SleepTimerModalProps) {
  const { t } = useLanguage();
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(0);

  // 每次打开都从 0:00 开始选
  useEffect(() => {
    if (open) {
      setHours(0);
      setMinutes(0);
    }
  }, [open ]);

  if (!open) return null;

  const totalMinutes = hours * 60 + minutes;
  const presets = [15, 30, 45, 60, 90];

  return (
    <div
      className='fixed inset-0 z-[11000] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4'
      onClick={onClose}
    >
      <div
        className='glass-menu animate-modal-pop w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[85vh] flex flex-col'
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题 */}
        <div className='flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800'>
          <h2 className='text-base font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2'>
            <Clock className='w-5 h-5 text-green-500' />
            {t('sleepTimer')}
          </h2>
          <button
            onClick={onClose}
            className='p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800'
          >
            <X className='w-5 h-5' />
          </button>
        </div>

        <div className='flex-1 overflow-y-auto px-4 py-3 space-y-4'>
          {/* 已有定时在跑：显示剩余时间 + 取消 */}
          {remainingMs != null && (
            <div className='rounded-xl bg-green-50 dark:bg-green-900/20 ring-1 ring-green-500/30 p-3 text-center space-y-2'>
              <p className='text-xs text-gray-500 dark:text-gray-400'>
                {t('sleepTimerRemaining')}
              </p>
              <p className='text-3xl font-mono font-bold text-green-600 dark:text-green-400'>
                {formatRemaining(remainingMs)}
              </p>
              <button
                onClick={onCancel}
                className='rounded-lg bg-gray-200 dark:bg-gray-700 px-4 py-2 text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors'
              >
                {t('sleepTimerCancel')}
              </button>
            </div>
          )}

          {/* 预设时长：点一个就直接开始计时并关闭弹窗 */}
          <div>
            <p className='text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
              {t('sleepTimerPresets')}
            </p>
            <div className='grid grid-cols-5 gap-2'>
              {presets.map((m) => (
                <button
                  key={m}
                  onClick={() => onStart(m)}
                  className='rounded-xl bg-gray-50 dark:bg-gray-800/80 px-1 py-2.5 text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-green-50 dark:hover:bg-green-900/20 hover:text-green-600 dark:hover:text-green-400 transition-colors'
                >
                  {m} {t('sleepTimerMinutes')}
                </button>
              ))}
            </div>
          </div>

          {/* 自定义时间：滚动钟式滚轮 */}
          <div>
            <p className='text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
              {t('sleepTimerCustom')}
            </p>
            <div className='flex gap-2'>
              <WheelPicker
                label={t('sleepTimerHours')}
                min={0}
                max={12}
                value={hours}
                onChange={setHours}
              />
              <WheelPicker
                label={t('sleepTimerMinutes')}
                min={0}
                max={59}
                value={minutes}
                onChange={setMinutes}
              />
            </div>
            <button
              onClick={() => {
                if (totalMinutes > 0) onStart(totalMinutes);
              }}
              disabled={totalMinutes === 0}
              className='mt-3 w-full rounded-lg bg-green-600 px-3 py-2.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 transition-colors'
            >
              {t('sleepTimerStart')}
            </button>
            {totalMinutes === 0 && (
              <p className='mt-2 text-center text-xs text-gray-400 dark:text-gray-500'>
                {t('sleepTimerZero')}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
