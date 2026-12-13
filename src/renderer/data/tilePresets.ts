
export interface TilePreset {
  id: string;
  manufacturer: string;
  model: string;
  width: number; // mm
  height: number; // mm
  resolutionX: number; // px
  resolutionY: number; // px
}

export const TILE_PRESETS: TilePreset[] = [
  {
    id: 'roe_bp2v2',
    manufacturer: 'ROE',
    model: 'Black Pearl BP2V2',
    width: 500,
    height: 500,
    resolutionX: 176, // 2.84mm pixel pitch
    resolutionY: 176
  },
  {
    id: 'roe_onyx',
    manufacturer: 'ROE',
    model: 'Black Onyx',
    width: 500,
    height: 500,
    resolutionX: 176, // 2.84mm pixel pitch
    resolutionY: 176
  },
  {
    id: 'roe_obsidian',
    manufacturer: 'ROE',
    model: 'Obsidian',
    width: 500,
    height: 500,
    resolutionX: 192, // ~2.6mm pixel pitch
    resolutionY: 192
  },
  {
    id: 'custom',
    manufacturer: 'Custom',
    model: 'Manual Setup',
    width: 500,
    height: 500,
    resolutionX: 128,
    resolutionY: 128
  }
];
