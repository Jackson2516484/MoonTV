/* eslint-disable react-hooks/exhaustive-deps */

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { GlassTabs } from '@/components/liquid-glass';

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

  return (
    <GlassTabs
      aria-label={t('pageSwitch')}
      size='md'
      value={active}
      onValueChange={onChange}
      options={options}
      className={className}
    />
  );
};

export default CapsuleSwitch;
