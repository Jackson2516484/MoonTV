'use client';

import { Bot, Check, Clapperboard, Eraser, Globe, KeyRound, Save, Settings2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  AI_PROVIDERS,
  clearLocalAISettings,
  getLocalAISettings,
  LocalAISettings,
  saveLocalAISettings,
} from '@/lib/ai.settings';
import {
  clearTmdbApiKey,
  getTmdbApiKey,
  saveTmdbApiKey,
} from '@/lib/tmdb';
import { useLanguage } from '@/contexts/LanguageContext';
import LanguageSelector from './LanguageSelector';

interface LocalSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function LocalSettingsModal({
  isOpen,
  onClose,
}: LocalSettingsModalProps) {
  const { t } = useLanguage();

  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState('custom');
  const [apiKey, setApiKey] = useState('');
  const [baseURL, setBaseURL] = useState('');
  const [model, setModel] = useState('');
  const [tip, setTip] = useState<string | null>(null);
  const [tmdbKey, setTmdbKey] = useState('');
  const [tmdbTip, setTmdbTip] = useState<string | null>(null);

  // 打开弹窗时加载本地保存的 AI 设置
  useEffect(() => {
    if (!isOpen) return;
    const settings = getLocalAISettings();
    if (settings) {
      setEnabled(settings.enabled);
      setProvider(settings.provider);
      setApiKey(settings.apiKey);
      setBaseURL(settings.baseURL);
      setModel(settings.model);
    } else {
      setEnabled(false);
      setProvider('custom');
      setApiKey('');
      setBaseURL('');
      setModel('');
    }
    setTip(null);
    // TMDB Key：和 AI Key 一样只存本机浏览器
    setTmdbKey(getTmdbApiKey() || '');
    setTmdbTip(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const applyProviderPreset = (key: string) => {
    setProvider(key);
    const preset = AI_PROVIDERS.find((p) => p.key === key);
    if (preset && preset.baseURL) {
      setBaseURL(preset.baseURL);
      if (preset.model) setModel(preset.model);
    }
  };

  const handleSave = () => {
    if (!apiKey.trim() || !baseURL.trim() || !model.trim()) {
      setTip(t('aiNeedAllFields'));
      return;
    }
    const settings: LocalAISettings = {
      enabled,
      provider,
      apiKey: apiKey.trim(),
      baseURL: baseURL.trim().replace(/\/+$/, ''),
      model: model.trim(),
    };
    saveLocalAISettings(settings);
    setTip(t('aiSaved'));
  };

  const handleClear = () => {
    clearLocalAISettings();
    setEnabled(false);
    setProvider('custom');
    setApiKey('');
    setBaseURL('');
    setModel('');
    setTip(t('aiCleared'));
  };

  // TMDB Key：输入即保存到本机（和 AI Key 一样只存浏览器本地）
  const handleTmdbKeyChange = (value: string) => {
    setTmdbKey(value);
    const v = value.trim();
    saveTmdbApiKey(v);
    setTmdbTip(v ? t('tmdbKeySaved') : null);
  };

  const handleTmdbClear = () => {
    clearTmdbApiKey();
    setTmdbKey('');
    setTmdbTip(t('tmdbKeyCleared'));
  };

  // 挂到 document.body：顶栏和下拉菜单自带 backdrop-filter / transform，
  // 会把里面的 fixed 元素“吸”成相对定位，弹窗就偏到一边去居中不了。
  // 用 Portal 绕开，弹窗永远相对整个屏幕居中。
  return createPortal(
    <div
      className='fixed inset-0 z-[9001] flex items-center justify-center p-4'
      role='dialog'
      aria-modal='true'
    >
      {/* 遮罩：点击关闭 */}
      <div
        className='absolute inset-0 bg-black/45 backdrop-blur-sm'
        onClick={onClose}
      />

      {/* 居中玻璃卡片 */}
      <div
        className='animate-modal-pop liquid-glass-strong relative w-full max-w-md rounded-[28px] shadow-2xl max-h-[86dvh] overflow-y-auto'
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className='flex items-center gap-3 px-5 pt-5 pb-4'>
          <span className='flex h-10 w-10 items-center justify-center rounded-full bg-green-500/15 text-green-600 dark:text-green-400'>
            <Settings2 className='w-5 h-5' />
          </span>
          <h3 className='flex-1 text-lg font-bold text-gray-900 dark:text-white'>
            {t('settings')}
          </h3>
          <button
            onClick={onClose}
            aria-label={t('close')}
            className='glass-icon-btn liquid-glass'
          >
            <X className='w-5 h-5 text-gray-500 dark:text-gray-300' />
          </button>
        </div>

        <div className='px-5 pb-6 space-y-6'>
          {/* 语言设置 */}
          <section>
            <div className='flex items-center gap-2 px-1 pb-2.5'>
              <Globe className='w-4 h-4 text-green-600 dark:text-green-400' />
              <span className='text-sm font-semibold text-gray-800 dark:text-gray-200'>
                {t('language')}
              </span>
            </div>
            <LanguageSelector />
          </section>

          {/* AI 设置 */}
          <section className='rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] p-4 space-y-4'>
            <div className='flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <Bot className='w-5 h-5 text-purple-500' />
                <span className='text-sm font-semibold text-gray-800 dark:text-gray-200'>
                  {t('aiSettings')}
                </span>
              </div>
              {/* 启用开关 */}
              <button
                onClick={() => setEnabled((v) => !v)}
                className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors ${
                  enabled ? 'bg-green-500' : 'bg-gray-300 dark:bg-gray-600'
                }`}
                role='switch'
                aria-checked={enabled}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow transition-transform ${
                    enabled ? 'translate-x-[22px]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* 供应商 */}
            <div>
              <label className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiProvider')}
              </label>
              <div className='grid grid-cols-3 gap-2'>
                {AI_PROVIDERS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => applyProviderPreset(p.key)}
                    className={`px-2 py-2 text-xs font-medium rounded-xl border transition-colors truncate ${
                      provider === p.key
                        ? 'bg-purple-500/15 border-purple-500/60 text-purple-700 dark:text-purple-300'
                        : 'border-black/10 dark:border-white/10 bg-white/50 dark:bg-white/5 text-gray-700 dark:text-gray-200 hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* API 地址 */}
            <div>
              <label className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiApiUrl')}
              </label>
              <input
                type='text'
                value={baseURL}
                onChange={(e) => setBaseURL(e.target.value)}
                placeholder='https://api.openai.com/v1'
                className='glass-input'
              />
            </div>

            {/* 模型 */}
            <div>
              <label className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiModelLabel')}
              </label>
              <input
                type='text'
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder='gpt-4o-mini'
                className='glass-input'
              />
            </div>

            {/* API Key */}
            <div>
              <label className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiApiKey')}
              </label>
              <div className='relative'>
                <KeyRound className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none' />
                <input
                  type='password'
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder='sk-...'
                  className='glass-input pl-9'
                />
              </div>
            </div>

            {/* 操作按钮 */}
            <div className='flex items-center gap-2 pt-1'>
              <button
                onClick={handleSave}
                className='flex items-center gap-1.5 rounded-full bg-green-600 px-5 py-2.5 text-sm font-medium text-white shadow-md hover:bg-green-700 active:scale-95 transition-all'
              >
                <Save className='w-4 h-4' />
                {t('aiSave')}
              </button>
              <button
                onClick={handleClear}
                className='flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/15 bg-white/50 dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-white/70 dark:hover:bg-white/10 active:scale-95 transition-all'
              >
                <Eraser className='w-4 h-4' />
                {t('aiClear')}
              </button>
            </div>

            {tip && (
              <p className='flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400'>
                <Check className='w-3.5 h-3.5' />
                {tip}
              </p>
            )}
            <p className='text-xs text-gray-400 dark:text-gray-500 leading-relaxed'>
              {t('aiSettingsHint')}
            </p>
          </section>

          {/* TMDB 翻译：作品标题/简介的多语言 */}
          <section className='rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] p-4 space-y-4'>
            <div className='flex items-center gap-2'>
              <Clapperboard className='w-5 h-5 text-green-500' />
              <span className='text-sm font-semibold text-gray-800 dark:text-gray-200'>
                {t('tmdbSettings')}
              </span>
            </div>

            {/* TMDB API Key */}
            <div>
              <label className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('tmdbApiKey')}
              </label>
              <div className='relative'>
                <KeyRound className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none' />
                <input
                  type='password'
                  value={tmdbKey}
                  onChange={(e) => handleTmdbKeyChange(e.target.value)}
                  placeholder='TMDB API Key'
                  className='glass-input pl-9'
                />
              </div>
            </div>

            <div className='flex items-center gap-2'>
              <button
                onClick={handleTmdbClear}
                className='flex items-center gap-1.5 rounded-full border border-black/10 dark:border-white/15 bg-white/50 dark:bg-white/5 px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-white/70 dark:hover:bg-white/10 active:scale-95 transition-all'
              >
                <Eraser className='w-4 h-4' />
                {t('tmdbKeyClear')}
              </button>
              {tmdbTip && (
                <p className='flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400'>
                  <Check className='w-3.5 h-3.5' />
                  {tmdbTip}
                </p>
              )}
            </div>

            <p className='text-xs text-gray-400 dark:text-gray-500 leading-relaxed'>
              {t('tmdbKeyHint')}
            </p>
          </section>

          <p className='text-xs text-center text-gray-400 dark:text-gray-500'>
            {t('settingsSavedLocal')}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
