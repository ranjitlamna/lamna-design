import { useEffect, useReducer } from 'react';
import { Text } from 'react-konva';
import type { TextConfig } from 'konva/lib/shapes/Text';

const FALLBACK_FAMILY = 'system-ui, sans-serif';
let configuredFamily: string | undefined;

function getPlanFontFamily() {
  if (typeof document === 'undefined') return FALLBACK_FAMILY;
  // Canvas text cannot inherit CSS. Resolve the shared app token once per page load.
  configuredFamily ??= getComputedStyle(document.documentElement).getPropertyValue('--app-font').trim() || FALLBACK_FAMILY;
  return configuredFamily;
}

export function PlanText({ text, fontStyle = '500', ...props }: Omit<TextConfig, 'fontFamily'>) {
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  const family = getPlanFontFamily();
  const font = `${fontStyle} 16px ${family}`;
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  const ready = fonts?.check(font, text);

  useEffect(() => {
    if (!fonts || ready) return;
    let active = true;
    // Changing the family after loading tells Konva to remeasure and redraw the label.
    void fonts.load(font, text).then(() => {
      if (active) refresh();
    }, () => {
      // Keep the fallback if the font cannot be loaded.
    });
    return () => { active = false; };
  }, [font, fonts, ready, text]);

  return <Text {...props} text={text} fontStyle={fontStyle} fontFamily={ready ? family : FALLBACK_FAMILY} />;
}
