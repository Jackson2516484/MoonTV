import { ArrowLeft } from 'lucide-react';

import { GlassButton } from '@/components/liquid-glass';

export function BackButton() {
  return (
    <GlassButton
      size='md'
      className='w-10 !px-0'
      icon={<ArrowLeft />}
      aria-label='Back'
      onClick={() => window.history.back()}
    />
  );
}
