import { Fragment, jsx as baseJsx, jsxs as baseJsxs } from 'react/jsx-runtime';
import { localizeProps } from './runtime';

export { Fragment };
export const jsx: typeof baseJsx = (type, props, key) => baseJsx(type, localizeProps(type, props as Record<string, unknown>), key);
export const jsxs: typeof baseJsxs = (type, props, key) => baseJsxs(type, localizeProps(type, props as Record<string, unknown>), key);
