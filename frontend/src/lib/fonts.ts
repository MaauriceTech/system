/* Font choices shared by the workspaces and the public pages (Google Fonts, self-hosted via
   @fontsource). One saved choice per device, so a font picked on the home page carries over
   to the dashboard and back. */
export const FONT_KEY = 'nyeri-workspace-font';
export const FONTS = [
  { id: 'inter', name: 'Inter', family: 'Inter', note: 'Current, neutral' },
  { id: 'roboto-mono', name: 'Roboto Mono', family: 'Roboto Mono', note: 'Monospace, techy' },
  { id: 'roboto-condensed', name: 'Roboto Condensed', family: 'Roboto Condensed', note: 'Narrow, fits more' },
  { id: 'merriweather', name: 'Merriweather', family: 'Merriweather', note: 'Classic serif, bookish' },
  { id: 'share-tech', name: 'Share Tech', family: 'Share Tech', note: 'Futuristic, squared' },
  { id: 'playwrite', name: 'Playwrite', family: 'Playwrite US Trad', note: 'Handwriting, personal' },
  { id: 'space-mono', name: 'Space Mono', family: 'Space Mono', note: 'Retro monospace' },
  { id: 'lora', name: 'Lora', family: 'Lora', note: 'Elegant serif' },
  { id: 'oswald', name: 'Oswald', family: 'Oswald', note: 'Tall, bold headlines' },
  { id: 'comfortaa', name: 'Comfortaa', family: 'Comfortaa', note: 'Rounded, playful' },
  { id: 'poppins', name: 'Poppins', family: 'Poppins', note: 'Geometric, friendly' },
] as const;
export type FontId = (typeof FONTS)[number]['id'];
export const DEFAULT_FONT: FontId = 'inter';

export function readFont(): FontId {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('font');
    const saved = fromUrl || localStorage.getItem(FONT_KEY);
    const hit = FONTS.find((f) => f.id === saved);
    if (hit) return hit.id;
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_FONT;
}

export function applyFont(id: FontId): void {
  const root = document.documentElement;
  if (id === DEFAULT_FONT) delete root.dataset.font;
  else root.dataset.font = id;
}

export function saveFont(id: FontId): void {
  try {
    localStorage.setItem(FONT_KEY, id);
  } catch {
    // ignore storage access issues
  }
}
