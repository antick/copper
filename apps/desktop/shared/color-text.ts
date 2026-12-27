const COLOR =
  /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(?:rgb|hsl|oklch|oklab|lab|lch|hwb)a?\([\d\s.,%/a-z+-]{3,60}\))$/i;

/** Whether some text is only a CSS color with an exact value. */
export const isColorText = (text: string) => COLOR.test(text.trim());
