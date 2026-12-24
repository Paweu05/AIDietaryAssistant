import { Platform } from 'react-native';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  primaryDark: string;
  primarySoft: string;
  primaryText: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  success: string;
  successSoft: string;
  kcal: string;
  kcalSoft: string;
  protein: string;
  proteinSoft: string;
  carbs: string;
  carbsSoft: string;
  fat: string;
  fatSoft: string;
  tabBar: string;
  tabBarBorder: string;
  overlay: string;
}

export interface AppTheme {
  isDark: boolean;
  colors: ThemeColors;
  spacing: {
    xs: number;
    sm: number;
    md: number;
    lg: number;
    xl: number;
    xxl: number;
  };
  radii: {
    sm: number;
    md: number;
    lg: number;
    xl: number;
    pill: number;
  };
  typography: {
    display: { fontSize: number; lineHeight: number; fontWeight: '700' };
    title: { fontSize: number; lineHeight: number; fontWeight: '700' };
    subtitle: { fontSize: number; lineHeight: number; fontWeight: '600' };
    body: { fontSize: number; lineHeight: number; fontWeight: '400' };
    bodyMedium: { fontSize: number; lineHeight: number; fontWeight: '500' };
    bodyStrong: { fontSize: number; lineHeight: number; fontWeight: '600' };
    caption: { fontSize: number; lineHeight: number; fontWeight: '500' };
    micro: { fontSize: number; lineHeight: number; fontWeight: '600' };
  };
  shadow: {
    card: object;
  };
}

const sharedTokens = {
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 22,
    pill: 999,
  },
  typography: {
    display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
    title: { fontSize: 21, lineHeight: 27, fontWeight: '700' as const },
    subtitle: { fontSize: 17, lineHeight: 23, fontWeight: '600' as const },
    body: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
    bodyMedium: { fontSize: 15, lineHeight: 21, fontWeight: '500' as const },
    bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
    caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const },
    micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const },
  },
};

export const lightTheme: AppTheme = {
  isDark: false,
  ...sharedTokens,
  colors: {
    background: '#F4F7F5',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfaceMuted: '#EAF0EC',
    border: '#DFE7E2',
    borderStrong: '#C5D2CA',
    text: '#111C17',
    textSecondary: '#4B5E54',
    textMuted: '#73857B',
    textInverse: '#FFFFFF',
    primary: '#059669',
    primaryDark: '#047857',
    primarySoft: '#D1FAE5',
    primaryText: '#065F46',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    info: '#2563EB',
    infoSoft: '#DBEAFE',
    success: '#059669',
    successSoft: '#D1FAE5',
    kcal: '#059669',
    kcalSoft: '#D1FAE5',
    protein: '#2563EB',
    proteinSoft: '#DBEAFE',
    carbs: '#D97706',
    carbsSoft: '#FEF3C7',
    fat: '#E11D48',
    fatSoft: '#FFE4E6',
    tabBar: '#FFFFFF',
    tabBarBorder: '#E2E9E4',
    overlay: 'rgba(12, 22, 17, 0.52)',
  },
  shadow: {
    card: Platform.select({
      ios: {
        shadowColor: '#0C1611',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }) as object,
  },
};

export const darkTheme: AppTheme = {
  isDark: true,
  ...sharedTokens,
  colors: {
    background: '#0B120F',
    surface: '#131D18',
    surfaceElevated: '#1A2620',
    surfaceMuted: '#1F2D26',
    border: '#24352D',
    borderStrong: '#344B40',
    text: '#ECF3EF',
    textSecondary: '#A8B8B0',
    textMuted: '#788B81',
    textInverse: '#0B120F',
    primary: '#34D399',
    primaryDark: '#10B981',
    primarySoft: 'rgba(52, 211, 153, 0.16)',
    primaryText: '#6EE7B7',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.16)',
    warning: '#FBBF24',
    warningSoft: 'rgba(251, 191, 36, 0.16)',
    info: '#60A5FA',
    infoSoft: 'rgba(96, 165, 250, 0.16)',
    success: '#34D399',
    successSoft: 'rgba(52, 211, 153, 0.16)',
    kcal: '#34D399',
    kcalSoft: 'rgba(52, 211, 153, 0.16)',
    protein: '#60A5FA',
    proteinSoft: 'rgba(96, 165, 250, 0.16)',
    carbs: '#FBBF24',
    carbsSoft: 'rgba(251, 191, 36, 0.16)',
    fat: '#FB7185',
    fatSoft: 'rgba(251, 113, 133, 0.16)',
    tabBar: '#111A16',
    tabBarBorder: '#213029',
    overlay: 'rgba(0, 0, 0, 0.72)',
  },
  shadow: {
    card: Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
      default: {},
    }) as object,
  },
};
