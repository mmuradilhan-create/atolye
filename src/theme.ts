import { Platform } from 'react-native';

// Renkler atölyeden: torna tezgâhı yeşili ve uyarı bandı sarısı.
// Sarı = almak, yeşil = bırakmak. Bu eşleşme bütün ekranlarda sabittir.
export const color = {
  page: '#ECEFEA',
  surface: '#FFFFFF',
  ink: '#1B2420',
  quiet: '#55625B',
  line: '#D3DAD2',
  green: '#2F5D50',
  greenTint: '#DDE9E2',
  onGreen: '#FFFFFF',
  yellow: '#F2B705',
  yellowTint: '#FCF0C4',
  onYellow: '#1B2420',
  amber: '#8A5A00',
  red: '#B3261E',
  redTint: '#FBE4E1',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 8, m: 12, l: 18 } as const;

/** Geniş ekranda (tablet, tarayıcı) içerik bu genişlikte kalır. */
export const MAX_WIDTH = 620;

export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(27,36,32,0.08)' },
  default: {
    shadowColor: '#1B2420', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
});
