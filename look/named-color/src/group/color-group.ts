export const ColorGroupItems = ['black', 'blue', 'brown', 'gray', 'green',
    'orange', 'pink', 'purple', 'red', 'yellow', 'white'] as const;
export type ColorGroup = typeof ColorGroupItems[number];
