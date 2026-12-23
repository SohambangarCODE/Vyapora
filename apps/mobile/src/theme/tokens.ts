/** Design tokens. Keep colours here so screens never hard-code values. */
export const colors = {
  primary: '#1F6FEB',
  primaryPressed: '#1858BC',
  onPrimary: '#FFFFFF',
  background: '#F7F8FA',
  surface: '#FFFFFF',
  border: '#E1E4E8',
  text: '#1B1F24',
  textMuted: '#57606A',
  danger: '#CF222E',
  success: '#1A7F37',
  warning: '#9A6700',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 6, md: 10, lg: 16, pill: 999 } as const;
export const font = { body: 16, small: 14, title: 22, heading: 18 } as const;
