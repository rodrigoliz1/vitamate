import { Lockup } from '../brand/Logo';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return <Lockup className={`brand-mark${compact ? ' brand-mark--compact' : ''}`} />;
}
