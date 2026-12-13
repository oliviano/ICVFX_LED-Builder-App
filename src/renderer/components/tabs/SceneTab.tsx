import { Box, Car, Eye, EyeOff, FileWarning, Move3d, Palette, Trash2, Upload, User, Users } from 'lucide-react';
import type { SceneObject } from '@shared/types';
import { importModel, relinkModel } from '@/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { fileName, useApp } from '@/store';
import { DEFAULT_COLORS } from '@/viewer/SceneObjects';
import { GizmoModeSwitch, LabeledNumber, PlacementFields, SectionTitle } from '../fields';

const ICONS = { puck: User, car: Car, model: Box } as const;

const SWATCHES = ['#d4d4d8', '#8a8f98', '#1f2023', '#f4f4f5', '#b91c1c', '#1d4ed8', '#15803d', '#d97706'];

/** Base colour of an object. FBX files keep their own materials until a colour is chosen. */
function ColorField({ object, onChange }: { object: SceneObject; onChange: (color: string | undefined) => void }) {
  const isFbx = object.kind === 'model' && !!object.path?.toLowerCase().endsWith('.fbx');
  const shown = object.color ?? DEFAULT_COLORS[object.kind];
  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/50 p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs text-zinc-200">
          <Palette className="size-3.5 text-zinc-400" />
          {object.kind === 'car' ? 'Paint colour' : 'Base colour'}
        </span>
        <button
          type="button"
          disabled={!object.color}
          onClick={() => onChange(undefined)}
          className="text-[10px] text-zinc-400 underline hover:text-zinc-100 disabled:no-underline disabled:opacity-40"
        >
          Reset
        </button>
      </div>
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          aria-label="Pick a colour"
          value={shown}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 shrink-0 cursor-pointer rounded border border-zinc-700 bg-transparent p-0.5"
        />
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Colour ${c}`}
            aria-pressed={object.color === c}
            onClick={() => onChange(c)}
            style={{ backgroundColor: c }}
            className={cn(
              'size-6 flex-1 rounded border transition-transform hover:scale-110',
              object.color === c ? 'border-blue-400 ring-1 ring-blue-400' : 'border-zinc-700',
            )}
          />
        ))}
      </div>
      {isFbx && !object.color && (
        <p className="text-[10px] text-zinc-500">Using the file's own materials. Pick a colour to override them.</p>
      )}
    </div>
  );
}

const UNIT_SCALES: [string, number][] = [
  ['m', 1],
  ['cm', 0.01],
  ['mm', 0.001],
  ['in', 0.0254],
];

function ObjectEditor({ object }: { object: SceneObject }) {
  const updateObject = useApp((s) => s.updateObject);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const setGizmoMode = useApp((s) => s.setGizmoMode);
  const missing = useApp((s) => (object.path ? s.missing.includes(object.path) : false));
  const update = (patch: Partial<SceneObject>) => updateObject(object.id, patch);

  return (
    <section className="space-y-3 border-t border-zinc-800 pt-5">
      <SectionTitle icon={Move3d}>Selected Object</SectionTitle>

      <Input aria-label="Object name" value={object.name} onChange={(e) => update({ name: e.target.value })} className="h-8 text-xs" />

      {object.kind === 'model' && object.path && (
        <div className={cn('flex items-center gap-2 rounded border p-2 text-[10px]', missing ? 'border-amber-700/60 bg-amber-950/30 text-amber-200' : 'border-zinc-800 text-zinc-500')}>
          {missing && <FileWarning className="size-3.5 shrink-0" />}
          <span className="min-w-0 flex-1 truncate font-mono" title={object.path}>
            {missing ? 'Not found: ' : ''}
            {fileName(object.path)}
          </span>
          <button type="button" className="shrink-0 underline hover:text-zinc-200" onClick={() => void relinkModel(object.id)}>
            {missing ? 'Relink…' : 'Replace…'}
          </button>
        </div>
      )}

      <ColorField object={object} onChange={(color) => update({ color })} />

      <GizmoModeSwitch mode={gizmoMode} onChange={setGizmoMode} />
      <PlacementFields value={object} onChange={update} />

      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <LabeledNumber label="Scale" min={0.0001} step={0.1} value={object.scale} onCommit={(v) => update({ scale: v })} />
        {object.kind === 'model' && (
          <div className="flex gap-1" title="The unit the file was modelled in">
            {UNIT_SCALES.map(([unit, scale]) => (
              <Button
                key={unit}
                variant={object.scale === scale ? 'default' : 'secondary'}
                size="xs"
                className="h-[26px] px-2"
                onClick={() => update({ scale })}
              >
                {unit}
              </Button>
            ))}
          </div>
        )}
      </div>
      {object.kind === 'model' && (
        <p className="text-[10px] leading-relaxed text-zinc-500">
          Looks far too big or small? Pick the unit the file was made in. FBX files are usually centimetres.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="sm" className="text-xs" onClick={() => update({ posY: 0, rotX: 0, rotZ: 0 })}>
          Stand on Floor
        </Button>
        <Button variant="outline" size="sm" className="text-xs" onClick={() => update({ posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0 })}>
          Reset to Origin
        </Button>
      </div>
    </section>
  );
}

export function SceneTab() {
  const objects = useApp((s) => s.objects);
  const selection = useApp((s) => s.selection);
  const select = useApp((s) => s.select);
  const addObject = useApp((s) => s.addObject);
  const updateObject = useApp((s) => s.updateObject);
  const removeObject = useApp((s) => s.removeObject);
  const selected = selection?.kind === 'object' ? objects.find((o) => o.id === selection.id) : undefined;

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle icon={Users}>Add to Scene</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => addObject('puck')}>
            <User /> Stand-In
          </Button>
          <Button variant="secondary" size="sm" className="text-xs" onClick={() => addObject('car')}>
            <Car /> Car
          </Button>
          <Button variant="secondary" size="sm" className="col-span-2 text-xs" onClick={() => void importModel()}>
            <Upload /> Import OBJ / FBX…
          </Button>
        </div>
      </section>

      <section>
        <SectionTitle icon={Box}>Objects</SectionTitle>
        {objects.length === 0 ? (
          <p className="rounded border border-dashed border-zinc-800 p-5 text-center text-xs text-zinc-500">
            Nothing in the scene yet. Add a stand-in or car for scale, or import your own model.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {objects.map((object) => {
              const Icon = ICONS[object.kind];
              const isSelected = selected?.id === object.id;
              return (
                <li
                  key={object.id}
                  className={cn(
                    'flex items-center gap-1 rounded border pr-1 transition-colors',
                    isSelected ? 'border-blue-500/70 bg-blue-500/10' : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => select(isSelected ? null : { kind: 'object', id: object.id })}
                    aria-pressed={isSelected}
                    className={cn('flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-xs font-medium', isSelected ? 'text-blue-100' : 'text-zinc-300', !object.visible && 'opacity-50')}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{object.name}</span>
                  </button>
                  <button
                    type="button"
                    title={object.visible ? 'Hide' : 'Show'}
                    aria-label={`${object.visible ? 'Hide' : 'Show'} ${object.name}`}
                    onClick={() => updateObject(object.id, { visible: !object.visible })}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    {object.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                  </button>
                  <button
                    type="button"
                    title="Remove from scene"
                    aria-label={`Remove ${object.name}`}
                    onClick={() => removeObject(object.id)}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-red-400"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {objects.length > 0 && !selected && (
          <p className="mt-2 text-[10px] text-zinc-500">Select an object here or click it in the viewport to move it.</p>
        )}
      </section>

      {selected && <ObjectEditor object={selected} />}
    </div>
  );
}
