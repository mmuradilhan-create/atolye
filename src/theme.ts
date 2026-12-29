import { Platform } from 'react-native';

// Renkler atölyeden: torna tezgâhı yeşili ve uyarı bandı sarısı.
// Sarı = almak, yeşil = bırakmak. Bu eşleşme bütün ekranlarda sabittir.
export const color = {
  page: '#ECEFEA',
  surface: '#FFFFFF',
  ink: '#1B2420',
  quiet: '#48554E',
  /** Yazı kutusunun içindeki örnek yazı. */
  hint: '#66736B',
  /** Ayırma çizgisi. */
  line: '#D3DAD2',
  /** Basılacak yerin kenarı; bilgi kartından ayrılsın diye çizgiden koyu (beyaza göre 3:1). */
  edge: '#87938C',
  /** Yazı kutusunun kenarı; boş kutu parlak ışıkta da seçilsin diye koyu. */
  field: '#7C8881',
  /** Basılı ve kapalı düğmenin, fotoğrafsız aletin zemini. */
  sunk: '#DDE3DB',
  green: '#2F5D50',
  greenDown: '#214439',
  greenTint: '#DDE9E2',
  onGreen: '#FFFFFF',
  yellow: '#F2B705',
  yellowDown: '#D49E00',
  yellowTint: '#FCF0C4',
  onYellow: '#1B2420',
  amber: '#8A5A00',
  red: '#B3261E',
  redTint: '#FBE4E1',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 10, m: 14, l: 20 } as const;

/** Geniş ekranda (tablet, tarayıcı) içerik bu genişlikte kalır. */
export const MAX_WIDTH = 620;

/** Kart kenarı: gölge parlak ışıkta kaybolur, ince çizgi kalır. */
export const shadow = {
  borderWidth: 1, borderColor: 'rgba(27,36,32,0.11)',
  ...Platform.select({
    web: { boxShadow: '0 1px 3px rgba(27,36,32,0.08)' },
    default: {
      shadowColor: '#1B2420', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
  }),
};
