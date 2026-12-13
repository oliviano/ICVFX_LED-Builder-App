import { Crosshair, Eye, FilePen, Film, FolderOpen, RefreshCw } from 'lucide-react';
import { reloadCameras } from '@/actions';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { lookAt } from '@/lib/camera';
import { screenCentre } from '@/lib/geometry';
import { activeScreen, useApp } from '@/store';
import { LabeledNumber, SectionTitle, SliderField, ToggleCard } from '../fields';

const FOCAL_PRESETS = [18, 24, 35, 50, 85];

export function CameraTab() {
  const config = useApp((s) => s.camera);
  const cameras = useApp((s) => s.cameras);
  const update = useApp((s) => s.updateCamera);
  const camera = cameras.find((c) => c.id === config.cameraBrand) ?? cameras[0];

  const setCamera = (id: string) => {
    const cam = cameras.find((c) => c.id === id) ?? cameras[0];
    const mode = cam.modes[0];
    // "Custom" keeps the current sensor size as a starting point.
    update(
      cam.id === 'custom'
        ? { cameraBrand: cam.id, sensorMode: mode.id }
        : { cameraBrand: cam.id, sensorMode: mode.id, sensorWidth: mode.width, sensorHeight: mode.height },
    );
  };

  const setMode = (id: string) => {
    const mode = camera.modes.find((m) => m.id === id);
    if (mode) update({ sensorMode: mode.id, sensorWidth: mode.width, sensorHeight: mode.height });
  };

  const aimAtActiveScreen = () => {
    const screen = activeScreen(useApp.getState());
    update(lookAt(config, screenCentre(screen)));
  };

  return (
    <div className="space-y-6">
      <ToggleCard
        icon={Crosshair}
        iconClass="text-red-500"
        label="Cine Mode"
        checked={config.isCineMode}
        onChange={(v) => update({ isCineMode: v })}
      />

      {!config.isCineMode && (
        <p className="rounded bg-zinc-900/40 p-4 text-center text-xs italic text-zinc-500">
          Enable Cine Mode to look through the camera and see the correct field of view.
        </p>
      )}

      {config.isCineMode && (
        <section>
          <SectionTitle
            aside={
              <Button variant="secondary" size="xs" title="Point the camera at the centre of the selected screen" onClick={aimAtActiveScreen}>
                <Eye /> Look At Screen
              </Button>
            }
          >
            Tripod Transform
          </SectionTitle>
          <div className="grid grid-cols-3 gap-2">
            <LabeledNumber center label="Pos X" step={0.5} value={config.posX} onCommit={(v) => update({ posX: v })} />
            <LabeledNumber center label="Pos Y" step={0.1} value={config.posY} onCommit={(v) => update({ posY: v })} />
            <LabeledNumber center label="Pos Z" step={0.5} value={config.posZ} onCommit={(v) => update({ posZ: v })} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <LabeledNumber center label="Pan" value={Math.round(config.rotY * 10) / 10} onCommit={(v) => update({ rotY: v })} />
            <LabeledNumber center label="Tilt" min={-90} max={90} value={Math.round(config.rotX * 10) / 10} onCommit={(v) => update({ rotX: v })} />
          </div>
          <p className="mt-2 text-[10px] italic text-zinc-500">
            Metres and degrees. You can also fly the camera in the viewport: the controls are listed top-right of the
            view.
          </p>
        </section>
      )}

      {config.isCineMode && (
        <section className="border-t border-zinc-800 pt-5">
          <SliderField
            label="Focal Length"
            unit="mm"
            value={config.focalLength}
            onChange={(v) => update({ focalLength: v })}
            min={12}
            max={300}
            entryMin={1}
            entryMax={2000}
          />
          <div className="mt-3 flex gap-2">
            {FOCAL_PRESETS.map((f) => (
              <Button
                key={f}
                variant={config.focalLength === f ? 'default' : 'secondary'}
                size="xs"
                className="min-w-0 flex-1 px-0"
                onClick={() => update({ focalLength: f })}
              >
                {f}mm
              </Button>
            ))}
          </div>
        </section>
      )}

      <section className="border-t border-zinc-800 pt-5">
        <SectionTitle icon={Film}>Camera Body</SectionTitle>
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="block text-[10px] font-medium text-zinc-500">Preset</label>
            <Select value={camera.id} onValueChange={setCamera}>
              <SelectTrigger size="sm" className="w-full text-xs" aria-label="Camera preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cameras.map((cam) => (
                  <SelectItem key={cam.id} value={cam.id} className="text-xs">
                    {cam.brand ? `${cam.brand} - ${cam.name}` : cam.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <label className="block text-[10px] font-medium text-zinc-500">Sensor Mode</label>
            <Select value={config.sensorMode} onValueChange={setMode}>
              <SelectTrigger size="sm" className="w-full text-xs" aria-label="Sensor mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {camera.modes.map((mode) => (
                  <SelectItem key={mode.id} value={mode.id} className="text-xs">
                    {mode.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {camera.id === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <LabeledNumber label="Sensor W (mm)" min={0.1} value={config.sensorWidth} onCommit={(v) => update({ sensorWidth: v })} />
              <LabeledNumber label="Sensor H (mm)" min={0.1} value={config.sensorHeight} onCommit={(v) => update({ sensorHeight: v })} />
            </div>
          )}

          <dl className="space-y-2 rounded border border-zinc-800/50 bg-zinc-900/30 p-3 text-xs">
            <div className="flex justify-between">
              <dt className="text-zinc-500">Sensor Dimensions</dt>
              <dd className="font-mono text-zinc-300">
                {config.sensorWidth.toFixed(2)} x {config.sensorHeight.toFixed(2)} mm
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-zinc-500">Aspect Ratio</dt>
              <dd className="font-mono text-blue-400">{(config.sensorWidth / config.sensorHeight).toFixed(3)} : 1</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="border-t border-zinc-800 pt-5">
        <SectionTitle icon={FilePen}>Camera Presets File</SectionTitle>
        <p className="mb-3 text-[11px] leading-relaxed text-zinc-400">
          The camera list comes from a JSON file you can edit to add cameras and sensor modes. Save the file, then
          reload it here.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" className="text-xs" onClick={() => void window.api.cameras.openFile()}>
            <FilePen /> Edit File
          </Button>
          <Button variant="outline" size="sm" className="text-xs" onClick={() => void reloadCameras()}>
            <RefreshCw /> Reload
          </Button>
        </div>
        <button
          type="button"
          onClick={() => void window.api.cameras.revealFile()}
          className="mt-2 flex w-full items-center justify-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300"
        >
          <FolderOpen className="size-3" /> Show file in folder
        </button>
      </section>
    </div>
  );
}
