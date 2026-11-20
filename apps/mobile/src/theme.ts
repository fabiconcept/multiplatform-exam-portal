// Design tokens — mirrors apps/web/tailwind.config.js
export const colors = {
  primary: {
    50: '#FFF9E6',
    100: '#FFF0B3',
    200: '#FFE680',
    300: '#FFD94D',
    400: '#FFCC1A',
    500: '#F5C518',
    600: '#D4A80F',
    700: '#A3820B',
    800: '#725B08',
    900: '#413404',
  },
  accent: {
    50: '#FFF3ED',
    100: '#FFE4D4',
    500: '#FF6B35',
    600: '#E5521C',
    700: '#B33F15',
  },
  bg: {
    50: '#F5F9FC',
    100: '#E8F0FE',
    200: '#D1E1FD',
  },
  neutral: {
    50: '#FAF8F6',
    100: '#F0ECE8',
    200: '#E1D9D0',
    300: '#D2C6B8',
    400: '#C3B3A0',
    500: '#B4A088',
    600: '#8C7A62',
    700: '#645646',
    800: '#3C332B',
    900: '#2A241E',
  },
  success: {
    50: '#E6F9EE',
    100: '#CCF3DD',
    500: '#00C355',
    600: '#00A344',
    700: '#008333',
  },
  warning: {
    50: '#FFF8E6',
    100: '#FFF1CC',
    500: '#FFB900',
    600: '#CC9400',
  },
  error: {
    50: '#FFEBEB',
    100: '#FFD6D6',
    500: '#FF3333',
    600: '#E52D2D',
    700: '#B32323',
  },
  white: '#FFFFFF',
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const shadow = {
  card: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
} as const;

/** Letter for an option index: 0 -> A, 1 -> B, ... */
export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/** Format seconds as mm:ss. */
export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
