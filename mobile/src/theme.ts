import '@/global.css';

import { Platform } from 'react-native';

// LOOMA "Street-Press" palette: newsprint ground, deep ink outlines, high-chroma signal bands.
export const colors = {
  bg: '#FAF7F2',
  surface: '#FFFFFF',
  low: '#F3F0EB',
  mid: '#E5E2DD',
  raised: '#F3F0EB',
  ink: '#111111',
  inkSoft: '#2B2B28',
  muted: '#5F5E5B',
  line: '#111111',
  lineSoft: '#C8C6C2',
  primary: '#D74220',
  primaryInk: '#0B0B0B',
  primarySoft: '#FFDAD2',
  primaryLine: '#D74220',
  coral: '#FA5B37',
  onCoral: '#111111',
  lime: '#C3F42A',
  onLime: '#161F00',
  limeSoft: '#DAFF73',
  blush: '#FFDAD2',
  onBlush: '#3D0600',
  teal: '#A1EFFF',
  onTeal: '#001F25',
  gold: '#C3F42A',
  goldSoft: '#DAFF73',
  success: '#16803C',
  successSoft: '#DCFCE7',
  onSuccessSoft: '#052E16',
  warning: '#B45309',
  warningSoft: '#FEF3C7',
  onWarningSoft: '#451A03',
  danger: '#BA1A1A',
  dangerSoft: '#FFDAD6',
  onDangerSoft: '#410002',
  overlay: 'rgba(17, 17, 17, 0.55)',
} as const;

export const radius = { xs: 2, sm: 4, md: 8, lg: 12, xl: 16, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const maxWidth = 640;

function hardShadow(offset: number) {
  return Platform.select({
    web: { boxShadow: `${offset}px ${offset}px 0px #111111` },
    default: {
      shadowColor: '#111111',
      shadowOpacity: 1,
      shadowRadius: 0,
      shadowOffset: { width: offset, height: offset },
      elevation: offset + 2,
    },
  }) as object;
}

export const shadow = hardShadow(3);
export const shadowSm = hardShadow(2);

export const fonts = {
  display: 'Anton_400Regular',
  body: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_600SemiBold',
} as const;

export const GIFT_INFO: Record<string, { name: string; emoji: string; blurb: string }> = {
  rose: { name: 'Rose', emoji: '🌹', blurb: 'A small thank-you' },
  sunflower: { name: 'Sunflower', emoji: '🌻', blurb: 'Bright and warm' },
  bouquet: { name: 'Bouquet', emoji: '💐', blurb: 'A big kind gesture' },
};
