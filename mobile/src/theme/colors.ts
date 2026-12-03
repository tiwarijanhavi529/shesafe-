export interface ThemeColors {
  background: string;
  card: string;
  cardAlt: string;
  primary: string;
  primaryText: string;
  sosRed: string;
  sosRedPressed: string;
  safeGreen: string;
  warningAmber: string;
  text: string;
  textMuted: string;
  border: string;
  dangerBg: string;
  dangerText: string;
}

export const LightTheme: ThemeColors = {
  background: '#F6F3F8',
  card: '#FFFFFF',
  cardAlt: '#EFEAF6',
  primary: '#3B2A7A',
  primaryText: '#FFFFFF',
  sosRed: '#D3202F',
  sosRedPressed: '#A91422',
  safeGreen: '#1E7E34',
  warningAmber: '#B86E00',
  text: '#1D1829',
  textMuted: '#5B526E',
  border: '#DFD8EA',
  dangerBg: '#FDECEC',
  dangerText: '#9E1420',
};

export const DarkTheme: ThemeColors = {
  background: '#12101A',
  card: '#1D1A29',
  cardAlt: '#29243B',
  primary: '#7D66D9',
  primaryText: '#FFFFFF',
  sosRed: '#E52838',
  sosRedPressed: '#B81B28',
  safeGreen: '#2CA246',
  warningAmber: '#E69A28',
  text: '#F5F2FA',
  textMuted: '#B8B0C8',
  border: '#352F4A',
  dangerBg: '#3D151B',
  dangerText: '#FF9AA2',
};
