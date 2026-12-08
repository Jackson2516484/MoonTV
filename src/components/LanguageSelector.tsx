'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { GlassButton } from '@/components/liquid-glass';

export default function LanguageSelector() {
  const { language, setLanguage } = useLanguage();

  const languages = [
    { code: 'zh-CN', label: '中文 (简体)' },
    { code: 'zh-TW', label: '中文 (繁體)' },
    { code: 'en', label: 'English' },
    { code: 'ja', label: '日本語' },
    { code: 'ar', label: 'العربية' },
    { code: 'fr', label: 'Français' },
  ] as const;

  return (
    <div className="grid grid-cols-2 gap-2">
      {languages.map((lang) => (
        <GlassButton
          key={lang.code}
          onClick={() => setLanguage(lang.code)}
          aria-pressed={language === lang.code}
          material={language === lang.code ? 'tinted' : 'clear'}
          className={`w-full ${
            language === lang.code
              ? 'bg-green-500/15 text-green-700 dark:text-green-300'
              : 'text-gray-700 dark:text-gray-200'
          }`}
        >
          {lang.label}
        </GlassButton>
      ))}
    </div>
  );
}
