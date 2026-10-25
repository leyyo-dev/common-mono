export const ColorToneItems = ['dark', 'light', 'medium'] as const;
export type ColorTone = typeof ColorToneItems[number];
