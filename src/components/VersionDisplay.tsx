/* eslint-disable @typescript-eslint/no-explicit-any, no-console */
'use client';

import { AlertCircle, CheckCircle, Heart, X } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { checkForUpdates, CURRENT_VERSION, UpdateStatus } from '@/lib/version';
import { useLanguage } from '@/contexts/LanguageContext';

export function VersionDisplay({
  className,
  donateOpen,
  onDonateOpenChange,
}: {
  className?: string;
  /** 受控的捐赠弹窗开关：不传时用内部 state。UserMenu 传它，在开弹窗时先关菜单。 */
  donateOpen?: boolean;
  onDonateOpenChange?: (open: boolean) => void;
}) {
  const { t } = useLanguage();
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const [internalDonateOpen, setInternalDonateOpen] = useState(false);
  const isDonateModalOpen = donateOpen ?? internalDonateOpen;
  const setIsDonateModalOpen = onDonateOpenChange ?? setInternalDonateOpen;

  useEffect(() => {
    const checkUpdate = async () => {
      try {
        const status = await checkForUpdates();
        setUpdateStatus(status);
      } catch (_) {
        // do nothing
      } finally {
        setIsChecking(false);
      }
    };
    checkUpdate();
  }, []);

  return (
    <>
      <button
        onClick={() => setIsDonateModalOpen(true)}
        className={
          className ||
          'absolute bottom-4 left-1/2 transform -translate-x-1/2 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 transition-colors cursor-pointer'
        }
      >
        <span className='font-mono'>v{CURRENT_VERSION}</span>
        {!isChecking && updateStatus !== UpdateStatus.FETCH_FAILED && (
          <div
            className={`flex items-center gap-1.5 ${
              updateStatus === UpdateStatus.HAS_UPDATE
                ? 'text-yellow-600 dark:text-yellow-400'
                : updateStatus === UpdateStatus.NO_UPDATE
                ? 'text-green-600 dark:text-green-400'
                : ''
            }`}
          >
            {updateStatus === UpdateStatus.HAS_UPDATE && (
              <>
                <AlertCircle className='w-3.5 h-3.5' />
                <span className='font-semibold text-xs'>{t('newUpdateAvailable')}</span>
              </>
            )}
            {updateStatus === UpdateStatus.NO_UPDATE && (
              <>
                <CheckCircle className='w-3.5 h-3.5' />
                <span className='font-semibold text-xs'>{t('alreadyLatest')}</span>
              </>
            )}
          </div>
        )}
      </button>

      {isDonateModalOpen &&
        createPortal(
          <div
            className='fixed inset-0 z-[9001] flex items-center justify-center p-4'
            role='dialog'
            aria-modal='true'
          >
            {/* 遮罩：点击关闭 */}
            <div
              className='absolute inset-0 bg-black/45 backdrop-blur-sm'
              onClick={() => setIsDonateModalOpen(false)}
            />

            {/* 居中玻璃卡片：挂到 body 上，顶栏 / 下拉菜单的
              backdrop-filter 不会再把它吸偏，永远相对屏幕居中 */}
            <div
              onClick={(e) => e.stopPropagation()}
              className='animate-modal-pop liquid-glass-strong relative w-full max-w-md rounded-[28px] shadow-2xl max-h-[86dvh] overflow-y-auto'
            >
              <div className='flex items-center gap-3 px-5 pt-5 pb-4'>
                <span className='flex h-10 w-10 items-center justify-center rounded-full bg-green-500/15 text-green-600 dark:text-green-400'>
                  <Heart className='w-5 h-5' />
                </span>
                <h3 className='flex-1 text-lg font-bold text-gray-900 dark:text-white'>
                  {t('thanksForSupport')}
                </h3>
                <button
                  onClick={() => setIsDonateModalOpen(false)}
                  aria-label={t('close')}
                  className='glass-icon-btn liquid-glass'
                >
                  <X className='w-5 h-5 text-gray-500 dark:text-gray-300' />
                </button>
              </div>

              <div className='px-5 pb-6 flex flex-col items-center gap-5'>
                {/* 两个收款码并排：小卡片 + 圆角 + 柔和投影 */}
                <div className='flex gap-4 w-full justify-center'>
                  <div className='flex flex-col items-center gap-2.5 flex-1 min-w-0 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] p-4'>
                    <div className='relative aspect-square w-full max-w-[150px] rounded-xl overflow-hidden shadow-md bg-white'>
                      <Image
                        src='/wechat_donate.jpg'
                        alt='WeChat'
                        fill
                        className='object-cover'
                      />
                    </div>
                    <p className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                      {t('wechatPay')}
                    </p>
                  </div>
                  <div className='flex flex-col items-center gap-2.5 flex-1 min-w-0 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] p-4'>
                    <div className='relative aspect-square w-full max-w-[150px] rounded-xl overflow-hidden shadow-md bg-white'>
                      <Image
                        src='/alipay_donate.jpg'
                        alt='AliPay'
                        fill
                        className='object-cover'
                      />
                    </div>
                    <p className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                      {t('alipay')}
                    </p>
                  </div>
                </div>
                <p className='text-center text-xs text-gray-400 dark:text-gray-500'>
                  {t('clickOutsideToClose')}
                </p>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}