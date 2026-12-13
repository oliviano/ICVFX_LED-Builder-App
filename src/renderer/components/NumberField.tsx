import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

const format = (v: number) => String(Math.round(v * 1000) / 1000);

interface NumberFieldProps {
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  className?: string;
  'aria-label'?: string;
}

/**
 * Numeric input that lets the user type freely (including clearing the field)
 * and only commits valid, in-range numbers. Reverts to the stored value on blur.
 */
export function NumberField({ value, onCommit, min, max, step, integer, className, ...rest }: NumberFieldProps) {
  const [text, setText] = useState(() => format(value));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(format(value));
  }, [value]);

  return (
    <input
      {...rest}
      type="number"
      value={text}
      min={min}
      max={max}
      step={step}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        setText(format(value));
      }}
      onChange={(e) => {
        setText(e.target.value);
        const n = integer ? parseInt(e.target.value, 10) : parseFloat(e.target.value);
        if (!Number.isFinite(n)) return;
        if (min !== undefined && n < min) return;
        if (max !== undefined && n > max) return;
        onCommit(n);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className={cn(
        'w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 font-mono text-xs text-zinc-100 outline-none focus:border-blue-500',
        className,
      )}
    />
  );
}
