'use client';

import { Bot, Check, Clapperboard, Eraser, Globe, KeyRound, Save, Settings2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Field, FieldLabel } from '@ui-sdk/react/field';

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
import { GlassButton } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogContent,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { Switch } from '@/components/liquid-glass/controls/Switch';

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

  return (
    <GlassDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <GlassDialogContent>
        {/* 头部 */}
        <div className='flex items-center gap-3'>
          <span className='flex h-10 w-10 items-center justify-center rounded-full bg-green-500/15 text-green-600 dark:text-green-400'>
            <Settings2 className='w-5 h-5' />
          </span>
          <GlassDialogTitle className='flex-1'>
            {t('settings')}
          </GlassDialogTitle>
          <GlassButton
            size='sm'
            icon={<X />}
            aria-label={t('close')}
            onClick={onClose}
            className='w-8 !px-0'
          />
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto space-y-6'>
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
              <Switch
                label=''
                size='md'
                color='#22c55e'
                checked={enabled}
                onChange={setEnabled}
              />
            </div>

            {/* 供应商：7 个选项，用 Select */}
            <GlassSelect
              label={t('aiProvider')}
              value={provider}
              onValueChange={(v) => {
                if (v) applyProviderPreset(v);
              }}
              options={AI_PROVIDERS.map((p) => ({
                value: p.key,
                label: p.label,
              }))}
            />

            {/* API 地址 */}
            <Field name='aiBaseURL'>
              <FieldLabel className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiApiUrl')}
              </FieldLabel>
              <GlassInput
                type='text'
                value={baseURL}
                onValueChange={setBaseURL}
                placeholder='https://api.openai.com/v1'
                aria-label={t('aiApiUrl')}
                className='w-full'
              />
            </Field>

            {/* 模型 */}
            <Field name='aiModel'>
              <FieldLabel className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiModelLabel')}
              </FieldLabel>
              <GlassInput
                type='text'
                value={model}
                onValueChange={setModel}
                placeholder='gpt-4o-mini'
                aria-label={t('aiModelLabel')}
                className='w-full'
              />
            </Field>

            {/* API Key */}
            <Field name='aiApiKey'>
              <FieldLabel className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('aiApiKey')}
              </FieldLabel>
              <GlassInput
                type='password'
                value={apiKey}
                onValueChange={setApiKey}
                placeholder='sk-...'
                aria-label={t('aiApiKey')}
                start={<KeyRound />}
                className='w-full'
              />
            </Field>

            {/* 操作按钮 */}
            <div className='flex items-center gap-2 pt-1'>
              <GlassButton
                onClick={handleSave}
                material='tinted'
                className='bg-green-600 text-white'
                icon={<Save />}
              >
                {t('aiSave')}
              </GlassButton>
              <GlassButton onClick={handleClear} icon={<Eraser />}>
                {t('aiClear')}
              </GlassButton>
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
            <Field name='tmdbApiKey'>
              <FieldLabel className='block text-xs font-medium text-gray-500 dark:text-gray-400 mb-2'>
                {t('tmdbApiKey')}
              </FieldLabel>
              <GlassInput
                type='password'
                value={tmdbKey}
                onValueChange={handleTmdbKeyChange}
                placeholder='TMDB API Key'
                aria-label={t('tmdbApiKey')}
                start={<KeyRound />}
                className='w-full'
              />
            </Field>

            <div className='flex items-center gap-2'>
              <GlassButton onClick={handleTmdbClear} icon={<Eraser />}>
                {t('tmdbKeyClear')}
              </GlassButton>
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
      </GlassDialogContent>
    </GlassDialog>
  );
}
