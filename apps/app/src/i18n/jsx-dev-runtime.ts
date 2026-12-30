import { Fragment, jsxDEV as baseJsxDEV } from 'react/jsx-dev-runtime';
import { localizeProps } from './runtime';

export { Fragment };
export const jsxDEV: typeof baseJsxDEV = (type, props, key, isStatic, source, self) =>
  baseJsxDEV(type, localizeProps(type, props as Record<string, unknown>), key, isStatic, source, self);
