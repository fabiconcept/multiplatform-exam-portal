// Design tokens — mirrors apps/web/tailwind.config.js
// Light palette (default). Use useColors() in screens so dark mode applies.

export const lightColors = {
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

export const darkColors = {
  primary: {
    50: '#221D04',
    100: '#332C06',
    200: '#4A4009',
    300: '#725B08',
    400: '#A3820B',
    500: '#F5C518',
    600: '#FFD94D',
    700: '#FFE680',
    800: '#FFF0B3',
    900: '#FFF9E6',
  },
  accent: {
    50: '#2B1409',
    100: '#401C0E',
    500: '#FF6B35',
    600: '#FF8A5B',
    700: '#FFA57D',
  },
  bg: {
    50: '#0E1013',
    100: '#14171C',
    200: '#1B1F26',
  },
  neutral: {
    50: '#121419',
    100: '#1A1D24',
    200: '#262A33',
    300: '#343945',
    400: '#4A5160',
    500: '#6B7383',
    600: '#8B93A3',
    700: '#AEB6C4',
    800: '#D0D6E0',
    900: '#EEF1F6',
  },
  success: {
    50: '#0B2417',
    100: '#123324',
    500: '#00C355',
    600: '#2BD96F',
    700: '#5CE692',
  },
  warning: {
    50: '#2A2105',
    100: '#3D3008',
    500: '#FFB900',
    600: '#FFCB3D',
  },
  error: {
    50: '#2B0F0F',
    100: '#3F1616',
    500: '#FF5555',
    600: '#FF7373',
    700: '#FF9494',
  },
  white: '#171A20',
} as const;

// Widen literal hex types so light & dark palettes share one `Colors` type.
type Widen<T> = { [K in keyof T]: T[K] extends object ? Widen<T[K]> : string };

export type Colors = Widen<typeof lightColors>;
export type ThemeMode = 'light' | 'dark';

/** Static light palette — for non-reactive use (splash, constants). */
export const colors = lightColors;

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
