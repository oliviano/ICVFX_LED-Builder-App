import { useEffect, useRef } from 'react';
import { FileDown, Grid3X3, Link2, Maximize, Move3d, Sliders } from 'lucide-react';
import type { OriginX, OriginY, ScreenGeometry } from '@shared/types';
import { openExportObjDialog } from '@/components/ExportObjDialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TILE_PRESETS } from '@/data/tilePresets';
import { cn } from '@/lib/utils';
import { useActiveScreen, useApp } from '@/store';
import { GizmoModeSwitch, LabeledNumber, PlacementFields, SectionTitle, Segmented, SliderField } from '../fields';
import { PresetManager } from '../PresetManager';
import { ScreenList } from '../ScreenList';
import { NumberField } from '../NumberField';

export function LayoutTab() {
  const config = useActiveScreen();
  const updateScreen = useApp((s) => s.updateScreen);
  const update = (patch: Parameters<typeof updateScreen>[1]) => updateScreen(config.id, patch);
  const selection = useApp((s) => s.selection);
  const select = useApp((s) => s.select);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const setGizmoMode = useApp((s) => s.setGizmoMode);
  const screenCount = useApp((s) => s.screens.length);
  const gizmoOn = selection?.kind === 'screen' && selection.id === config.id;
  const selectedJoint = useApp((s) => s.selectedJoint);
  const selectJoint = useApp((s) => s.selectJoint);
  const setJointAngle = useApp((s) => s.setJointAngle);
  const selectedRow = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    if (selectedJoint !== null) selectedRow.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedJoint]);

  const setTilePreset = (id: string) => {
    const preset = TILE_PRESETS.find((p) => p.id === id);
    if (preset && id !== 'custom') {
      update({
        tilePreset: id,
        tileWidth: preset.width,
        tileHeight: preset.height,
        tileResolutionX: preset.resolutionX,
        tileResolutionY: preset.resolutionY,
      });
    } else {
      update({ tilePreset: 'custom' });
    }
  };

  // Editing a tile value by hand means it no longer matches a catalogue preset.
  const setTileValue = (key: keyof ScreenGeometry) => (value: number) => update({ [key]: value, tilePreset: 'custom' });

  const setCurveMode = (mode: ScreenGeometry['curveMode']) => {
    if (mode === config.curveMode) return;
    if (mode === 'individual') {
      update({ curveMode: mode, curveAngles: Array(Math.max(0, config.columns - 1)).fill(config.curveAngle) });
    } else {
      update({ curveMode: mode });
    }
  };

  return (
    <div className="space-y-8">
      <ScreenList />
      <PresetManager />

      <section>
        <SectionTitle icon={Grid3X3}>Array Layout</SectionTitle>
        <div className="space-y-4">
          <SliderField
            label="Columns"
            value={config.columns}
            onChange={(v) => update({ columns: v })}
            min={1}
            max={50}
            entryMax={100}
            integer
          />
          <SliderField
            label="Rows"
            value={config.rows}
            onChange={(v) => update({ rows: v })}
            min={1}
            max={20}
            entryMax={50}
            integer
          />
        </div>
      </section>

      <section>
        <SectionTitle icon={Maximize} aside={<span className="text-[10px] text-zinc-500">mm / px</span>}>
          Tile Specs
        </SectionTitle>
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="block text-[10px] font-medium text-zinc-500">Preset</label>
            <Select value={config.tilePreset} onValueChange={setTilePreset}>
              <SelectTrigger size="sm" className="w-full text-xs" aria-label="Tile preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TILE_PRESETS.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.manufacturer === 'Custom' ? p.model : `${p.manufacturer} ${p.model}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <LabeledNumber label="Width (mm)" value={config.tileWidth} min={1} onCommit={setTileValue('tileWidth')} />
            <LabeledNumber label="Height (mm)" value={config.tileHeight} min={1} onCommit={setTileValue('tileHeight')} />
            <LabeledNumber
              label="Res X (px)"
              value={config.tileResolutionX}
              min={1}
              integer
              onCommit={setTileValue('tileResolutionX')}
            />
            <LabeledNumber
              label="Res Y (px)"
              value={config.tileResolutionY}
              min={1}
              integer
              onCommit={setTileValue('tileResolutionY')}
            />
          </div>
        </div>
      </section>

      <section>
        <SectionTitle
          icon={Sliders}
          aside={
            <Segmented
              value={config.curveMode}
              onChange={setCurveMode}
              options={[
                { value: 'uniform', label: 'Uniform' },
                { value: 'individual', label: 'Joints' },
              ]}
            />
          }
        >
          Curvature
        </SectionTitle>

        {config.curveMode === 'uniform' ? (
          <div>
            <SliderField
              label="Angle per Joint (°)"
              value={config.curveAngle}
              onChange={(v) => update({ curveAngle: v })}
              min={-15}
              max={15}
              step={0.5}
              entryMin={-90}
              entryMax={90}
            />
            <div className="flex justify-between px-1 pt-2 text-[10px] text-zinc-600">
              <span>Convex</span>
              <span>Flat</span>
              <span>Concave</span>
            </div>
          </div>
        ) : config.columns <= 1 ? (
          <div className="rounded border border-zinc-800 p-4 text-center text-xs text-zinc-500">
            No joints available. Increase columns.
          </div>
        ) : (
          <div className="thin-scroll max-h-72 overflow-y-auto rounded border border-zinc-800 bg-zinc-900/50">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-zinc-900 text-zinc-500">
                <tr>
                  <th className="p-2 font-normal">Joint</th>
                  <th className="p-2 text-right font-normal">Angle (°)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {config.curveAngles.map((angle, i) => {
                  const isSelected = selectedJoint === i;
                  return (
                    <tr
                      key={i}
                      ref={isSelected ? selectedRow : null}
                      className={cn('transition-colors hover:bg-zinc-800/50', isSelected && 'bg-blue-900/20')}
                      onClick={() => selectJoint(i)}
                    >
                      <td className="p-2 font-mono text-zinc-400">
                        <div className="flex items-center gap-1">
                          <Link2 className={cn('size-3', isSelected ? 'text-blue-400' : 'opacity-50')} />
                          <span className={cn(isSelected && 'text-blue-200')}>{i + 1}</span>
                          <span className="ml-1 text-zinc-600">
                            ({i + 1}-{i + 2})
                          </span>
                        </div>
                      </td>
                      <td className="p-2">
                        <NumberField
                          aria-label={`Joint ${i + 1} angle`}
                          value={angle}
                          step={0.5}
                          min={-90}
                          max={90}
                          onCommit={(v) => {
                            setJointAngle(i, v);
                            selectJoint(i);
                          }}
                          className={cn(
                            'bg-zinc-950 px-1 py-0.5 text-right',
                            isSelected ? 'border-blue-500 text-blue-300' : 'text-orange-300',
                          )}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          icon={Move3d}
          aside={
            <Button
              variant={gizmoOn ? 'default' : 'secondary'}
              size="xs"
              title="Show move / rotate handles on this screen in the viewport"
              onClick={() => select(gizmoOn ? null : { kind: 'screen', id: config.id })}
            >
              {gizmoOn ? 'Gizmo On' : 'Use Gizmo'}
            </Button>
          }
        >
          Placement
        </SectionTitle>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="block text-[10px] font-medium text-zinc-500">Origin (horizontal)</label>
              <Segmented<OriginX>
                value={config.originX}
                onChange={(v) => update({ originX: v })}
                options={[
                  { value: 'left', label: 'Left' },
                  { value: 'center', label: 'Centre' },
                  { value: 'right', label: 'Right' },
                ]}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[10px] font-medium text-zinc-500">Origin (vertical)</label>
              <Segmented<OriginY>
                value={config.originY}
                onChange={(v) => update({ originY: v })}
                options={[
                  { value: 'bottom', label: 'Bottom' },
                  { value: 'center', label: 'Centre' },
                  { value: 'top', label: 'Top' },
                ]}
              />
            </div>
          </div>
          <PlacementFields value={config} onChange={update} />
          {gizmoOn && <GizmoModeSwitch mode={gizmoMode} onChange={setGizmoMode} />}
          <p className="text-[10px] leading-relaxed text-zinc-500">
            The origin is the point of the screen that sits at X/Y/Z, and the pivot it rotates about. Tilt -90° lays a
            screen flat as a ceiling (facing down); +90° as a floor.
          </p>
        </div>
      </section>

      <section className="border-t border-zinc-800 pt-5">
        <Button className="w-full font-bold" onClick={openExportObjDialog}>
          <FileDown /> Export .OBJ
        </Button>
        <p className="mt-2 text-center text-[10px] text-zinc-500">
          {screenCount > 1 ? `All ${screenCount} screens, placed as shown. ` : ''}Quads (1 per tile) + UVs, in metres
        </p>
      </section>
    </div>
  );
}
