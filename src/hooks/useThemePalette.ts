import { useMemo } from 'react';
import { usePennyStore } from '@/store/usePennyStore';
import { getPalette, type ColorPalette } from '@/theme';

export function useThemePalette(): ColorPalette {
  const theme = usePennyStore((s) => s.settings.theme);
  return useMemo(() => getPalette(theme), [theme]);
}
