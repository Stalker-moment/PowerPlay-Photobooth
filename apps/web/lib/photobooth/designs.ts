export type BoothLayout = '4-cut' | '2-cut' | 'polaroid' | 'grid-4' | 'wide-3';
export type BoothStyleId = 'signature' | 'film' | 'ribbon' | 'gingham' | 'garden' | 'cherry' | 'journal' | 'ticket';
export interface FramePalette { id: string; name: string; bg: string; text: string; border: string }
export interface BoothStyle { id: BoothStyleId; name: string; description: string; category: 'Minimal' | 'Playful' | 'Editorial'; palette: FramePalette }
export const BOOTH_LAYOUTS: { id: BoothLayout; name: string; shots: number; width: number; height: number; columns: number }[] = [
  { id: '4-cut', name: 'Classic strip', shots: 4, width: 1200, height: 3600, columns: 1 },
  { id: '2-cut', name: 'Duo postcard', shots: 2, width: 1200, height: 1800, columns: 1 },
  { id: 'polaroid', name: 'Solo polaroid', shots: 1, width: 1200, height: 1500, columns: 1 },
  { id: 'grid-4', name: 'Four together', shots: 4, width: 1800, height: 2400, columns: 2 },
  { id: 'wide-3', name: 'Cinema trio', shots: 3, width: 2400, height: 1200, columns: 3 },
];
export const BOOTH_STYLES: BoothStyle[] = [
  { id: 'signature', name: 'Soft blue', description: 'A little blue. All you.', category: 'Minimal', palette: { id: 'signature', name: 'CAM. Blue', bg: '#DDE9F8', text: '#304B70', border: '#A7BEDC' } },
  { id: 'film', name: 'After hours', description: 'Your own little film roll.', category: 'Editorial', palette: { id: 'film', name: 'Midnight', bg: '#202C3A', text: '#F2EEDC', border: '#B7A57F' } },
  { id: 'ribbon', name: 'Ribbon club', description: 'Tied up in a good memory.', category: 'Playful', palette: { id: 'ribbon', name: 'Blush', bg: '#F8E4EC', text: '#84546C', border: '#D39AB2' } },
  { id: 'gingham', name: 'Picnic date', description: 'Checks, smiles, and sunshine.', category: 'Playful', palette: { id: 'gingham', name: 'Gingham Blue', bg: '#ECF3FC', text: '#3E628F', border: '#BCD1EB' } },
  { id: 'garden', name: 'Garden notes', description: 'Small flowers. Big feelings.', category: 'Playful', palette: { id: 'garden', name: 'Botanical', bg: '#F5F2E5', text: '#4C654E', border: '#9DAC8C' } },
  { id: 'cherry', name: 'Cherry on top', description: 'A sweet little keepsake.', category: 'Playful', palette: { id: 'cherry', name: 'Cherry Cream', bg: '#FFF0E7', text: '#A94D56', border: '#DFB4A8' } },
  { id: 'journal', name: 'The daily CAM.', description: 'Today deserves a headline.', category: 'Editorial', palette: { id: 'journal', name: 'Newsprint', bg: '#F1EEE5', text: '#3C403F', border: '#B9B6AC' } },
  { id: 'ticket', name: 'Admit us', description: 'A ticket back to this moment.', category: 'Editorial', palette: { id: 'ticket', name: 'Ticket Blue', bg: '#E3EDF8', text: '#34516F', border: '#A2B6D0' } },
];
export const getBoothLayout = (id: BoothLayout) => BOOTH_LAYOUTS.find((layout) => layout.id === id)!;
export const getBoothStyle = (id: BoothStyleId) => BOOTH_STYLES.find((style) => style.id === id)!;
export interface PhotoWindow { x: number; y: number; width: number; height: number }
export function getPhotoWindows(layoutId: BoothLayout): PhotoWindow[] {
  const layout = getBoothLayout(layoutId);
  const { width, height, columns, shots } = layout;
  const margin = width * (layoutId === 'wide-3' ? 0.035 : 0.085);
  const gap = width * 0.035;
  const top = layoutId === 'wide-3' ? height * 0.19 : width * 0.2;
  const bottom = layoutId === 'wide-3' ? height * 0.24 : width * 0.32;
  const rows = Math.ceil(shots / columns);
  const cellWidth = (width - margin * 2 - gap * (columns - 1)) / columns;
  const cellHeight = (height - top - bottom - gap * (rows - 1)) / rows;
  return Array.from({ length: shots }, (_, i) => ({ x: margin + (i % columns) * (cellWidth + gap), y: top + Math.floor(i / columns) * (cellHeight + gap), width: cellWidth, height: cellHeight }));
}

export interface EventBoothTemplate {
  id?: string;
  eventId?: string;
  name: string;
  layout: BoothLayout;
  style: BoothStyleId;
  defaultMode?: 'MODEL_1' | 'MODEL_2';
  primaryColor?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  borderColor?: string | null;
  overlayUrl?: string | null;
  logoUrl?: string | null;
  customTitle?: string | null;
  customSubtitle?: string | null;
  poseGuidance?: string[] | null;
}

export const DEFAULT_POSE_GUIDANCE: string[] = [
  'Senyum Manis / Warm Smile',
  'Pose Dua Jari / Peace Sign',
  'Gaya Bebas Lucu / Candid & Silly',
  'Cinta / Heart Hands',
];
