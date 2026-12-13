import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { NumberField } from './NumberField';

export function SectionTitle({
  icon: Icon,
  children,
  aside,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-300">
        {Icon && <Icon className="size-4" />}
        {children}
      </h3>
      {aside}
    </div>
  );
}

/** Label + numeric entry on one line, slider underneath. */
export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  entryMin = min,
  entryMax = max,
  integer,
  unit,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Typed values may exceed the slider range. */
  entryMin?: number;
  entryMax?: number;
  integer?: boolean;
  unit?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <label className="text-zinc-400">{label}</label>
        <div className="flex items-center gap-1">
          <NumberField
            aria-label={label}
            value={value}
            onCommit={onChange}
            min={entryMin}
            max={entryMax}
            step={step}
            integer={integer}
            className="w-16 px-1 py-0.5 text-right text-blue-300"
          />
          {unit && <span className="w-4 text-[10px] text-zinc-500">{unit}</span>}
        </div>
      </div>
      <Slider
        aria-label={label}
        value={[Math.min(max, Math.max(min, value))]}
        min={min}
        max={max}
        step={step}
        onValueChange={([v]) => onChange(v)}
      />
    </div>
  );
}

/** Small stacked label + numeric entry, used in grids. */
export function LabeledNumber({
  label,
  center,
  ...props
}: { label: string; center?: boolean } & React.ComponentProps<typeof NumberField>) {
  return (
    <div className="space-y-1">
      <label className={cn('block text-[10px] font-medium text-zinc-500', center && 'text-center uppercase')}>
        {label}
      </label>
      <NumberField aria-label={label} {...props} className={cn(center && 'text-center', props.className)} />
    </div>
  );
}

export function ToggleCard({
  icon: Icon,
  iconClass,
  label,
  checked,
  onChange,
}: {
  icon: LucideIcon;
  iconClass?: string;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
      <span className="flex items-center gap-2 text-sm font-bold text-zinc-200">
        <Icon className={cn('size-4', iconClass)} />
        {label}
      </span>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  className?: string;
}) {
  return (
    <div className={cn('flex rounded border border-zinc-800 bg-zinc-900 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded px-2 py-1 text-[11px] transition-colors',
            value === o.value ? 'bg-zinc-700 text-white' : 'text-zinc-500 hover:text-zinc-300',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const PLACEMENT_KEYS = ['posX', 'posY', 'posZ', 'rotY', 'rotX', 'rotZ'] as const;
type PlacementKey = (typeof PLACEMENT_KEYS)[number];
const PLACEMENT_LABELS: Record<PlacementKey, string> = {
  posX: 'X (m)',
  posY: 'Y (m)',
  posZ: 'Z (m)',
  rotY: 'Yaw (°)',
  rotX: 'Tilt (°)',
  rotZ: 'Roll (°)',
};

/** Position (metres) and rotation (degrees) entry for a screen or object. */
export function PlacementFields({
  value,
  onChange,
}: {
  value: Record<PlacementKey, number>;
  onChange: (patch: Partial<Record<PlacementKey, number>>) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {PLACEMENT_KEYS.map((key) => (
        <LabeledNumber
          key={key}
          center
          label={PLACEMENT_LABELS[key]}
          step={key.startsWith('pos') ? 0.1 : 1}
          value={value[key]}
          onCommit={(v) => onChange({ [key]: v })}
        />
      ))}
    </div>
  );
}

/** Move / Rotate switch for the viewport gizmo. */
export function GizmoModeSwitch({
  mode,
  onChange,
}: {
  mode: 'translate' | 'rotate';
  onChange: (mode: 'translate' | 'rotate') => void;
}) {
  return (
    <Segmented
      value={mode}
      onChange={onChange}
      options={[
        { value: 'translate', label: 'Move (W)' },
        { value: 'rotate', label: 'Rotate (E)' },
      ]}
    />
  );
}
