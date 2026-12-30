import type { ElementType } from 'react';
import { translate, uiLanguage } from '@vitamate/domain';

/**
 * Traduce al dibujar: los componentes se escriben en español y los datos guardados
 * no cambian. Vite usa este módulo en lugar de react/jsx-runtime.
 */
const TEXT_PROPS = ['aria-label', 'aria-description', 'aria-valuetext', 'alt', 'title', 'placeholder', 'label', 'header', 'subHeader', 'message'];

const child = (value: unknown): unknown =>
  typeof value === 'string' ? translate(value) : Array.isArray(value) ? value.map(child) : value;

export function localizeProps(type: ElementType, props: Record<string, unknown>): Record<string, unknown> {
  if (uiLanguage() === 'es' || !props) return props;
  const next = { ...props };
  // translate="no": texto que escribió una persona (mensajes, publicaciones, nombres).
  if (props.translate !== 'no' && 'children' in props) next.children = child(props.children);
  // Los componentes propios reciben el texto original; se traduce donde se dibuja.
  if (typeof type !== 'function') {
    for (const key of TEXT_PROPS) if (typeof next[key] === 'string') next[key] = translate(next[key] as string);
    if (Array.isArray(next.buttons)) {
      next.buttons = next.buttons.map((button: unknown) => typeof button === 'string' ? translate(button)
        : button && typeof button === 'object' && 'text' in button ? { ...button, text: translate(String(button.text)) } : button);
    }
  }
  return next;
}
