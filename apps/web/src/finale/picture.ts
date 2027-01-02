// The picture to keep (design-spec.md section 12): 1080x1350, drawn in the browser from what the page already has. It has
// no address of the game on it, and nothing is sent anywhere.
import type { Piece, SeatId } from '@game/rules';
import { uk } from '../i18n/uk.js';
import { SEAT_COLORS } from '../scene/index.js';
import { EVENING, GLOW, SPARKS } from '../scene/podium.js';
import type { Fact } from './facts.js';

export interface Picture {
  seat: SeatId;
  piece: Piece;
  name: string;
  place: number;
  // Under the name.
  line: string;
  netWorth: string;
  facts: Fact[];
  // The seats from the first to the last, for the colours of the fireworks.
  order: SeatId[];
}

const WIDTH = 1080;
const HEIGHT = 1350;
const MIDDLE = WIDTH / 2;
// The part of public/img/board.webp behind the piece.
const SQUARE = [150, 330, 1500, 1125] as const;
const SKY_HEIGHT = 810;
// x, y, radius.
const BURSTS = [
  [190, 270, 150],
  [890, 250, 165],
  [320, 520, 105],
  [800, 540, 110],
  [1010, 480, 80],
  [60, 500, 80],
] as const;

// The picture of a piece in the colour of its seat (dev/pictures.mjs).
export const pieceImage = (piece: Piece, seat: SeatId) => `/img/piece-${piece}${seat ? `-${seat}` : ''}.webp`;

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`no ${src}`));
    image.src = src;
  });

interface Type {
  font?: 'unbounded' | 'golos-text';
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  max?: number;
  // Between the letters, in em.
  gap?: number;
}
export async function draw({ seat, piece, name, place, line, netWorth, facts, order }: Picture): Promise<Blob> {
  const words = [uk.title, name, line, netWorth, ...facts.flatMap((fact) => Object.values(fact))].join('');
  const [square, figure] = await Promise.all([
    load('/img/board.webp'),
    load(pieceImage(piece, seat)),
    // A font that does not come leaves the picture in the next one.
    ...['800 40px unbounded', '600 40px golos-text', '500 40px golos-text'].map((font) =>
      document.fonts.load(font, words).catch(() => []),
    ),
  ]);

  const style = getComputedStyle(document.documentElement);
  const role = (name: string) => style.getPropertyValue(`--color-${name}`).trim();
  const [ink, paper, tile] = [role('text'), role('surface'), role('tile')];
  const plain: Type = { font: 'golos-text', weight: 500, color: role('text-muted'), gap: 0 };

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const x = canvas.getContext('2d') as CanvasRenderingContext2D;
  x.imageSmoothingQuality = 'high';

  // A text wider than its room gets smaller, never cut.
  function text(said: string, left: number, base: number, size: number, type: Type = {}) {
    const { font = 'unbounded', weight = 800, color = ink, align = 'center', max = WIDTH - 120, gap = -0.04 } = type;
    const set = (px: number) => {
      x.font = `${weight} ${px}px ${font}, sans-serif`;
      x.letterSpacing = `${(gap * px).toFixed(1)}px`;
    };
    x.textAlign = align;
    x.fillStyle = color;
    set(size);
    const wide = x.measureText(said).width;
    if (wide > max) set((size * max) / wide);
    x.fillText(said, left, base);
  }
  function box(left: number, top: number, wide: number, high: number, radius: number, fill: string, border = 0) {
    x.beginPath();
    x.roundRect(left, top, wide, high, radius);
    x.fillStyle = fill;
    x.fill();
    if (!border) return;
    x.lineWidth = border;
    x.strokeStyle = ink;
    x.stroke();
  }

  // The square in the evening.
  x.drawImage(square, ...SQUARE, 0, 0, WIDTH, SKY_HEIGHT);
  const evening = x.createLinearGradient(0, 0, 0, SKY_HEIGHT);
  EVENING.forEach((color, k) => {
    evening.addColorStop(k / (EVENING.length - 1), color);
  });
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = evening;
  x.fillRect(0, 0, WIDTH, SKY_HEIGHT);
  x.globalCompositeOperation = 'source-over';

  BURSTS.forEach(([left, top, radius], k) => {
    const spark = SPARKS[order[k % order.length] ?? 0] as string;
    x.lineWidth = 3;
    for (let ray = 0; ray < 34; ray++) {
      const far = radius * (0.55 + 0.045 * ((ray * 7) % 10));
      const [dx, dy] = [Math.cos(ray * 2.4) * far, Math.sin(ray * 2.4) * far];
      x.strokeStyle = x.fillStyle = ray % 6 ? spark : paper;
      x.globalAlpha = 0.5;
      x.beginPath();
      x.moveTo(left + dx * 0.45, top + dy * 0.45);
      x.lineTo(left + dx, top + dy);
      x.stroke();
      x.globalAlpha = 1;
      x.beginPath();
      x.arc(left + dx, top + dy, 5, 0, 7);
      x.fill();
    }
  });

  box(MIDDLE - 320, 44, 640, 100, 28, paper, 6);
  text(uk.title, MIDDLE, 113, 58, { max: 580 });

  // The piece on its step, in front of a soft light.
  const light = x.createRadialGradient(MIDDLE, 480, 40, MIDDLE, 480, 360);
  light.addColorStop(0, GLOW[0]);
  light.addColorStop(1, GLOW[1]);
  x.fillStyle = light;
  x.fillRect(0, 100, WIDTH, 720);
  box(MIDDLE - 170, 640, 340, 200, 20, paper, 6);
  box(MIDDLE - 184, 622, 368, 48, 16, SEAT_COLORS[seat] as string, 6);
  x.drawImage(figure, MIDDLE - 205, 196, 410, 451);

  box(-10, 770, WIDTH + 20, 620, 44, paper, 6);
  box(MIDDLE - 150, 728, 300, 84, 42, role('accent'), 6);
  text(uk.standings.rank(place), MIDDLE, 786, 42, { max: 260 });
  text(name, MIDDLE, 892, 66);
  text(line, MIDDLE, 940, 32, plain);
  text(netWorth, MIDDLE, 1034, 78);

  facts.forEach(({ title, value, note }, k) => {
    const left = 50 + (k % 2) * 500;
    const top = 1072 + Math.floor(k / 2) * 128;
    const type: Type = { ...plain, align: 'left', max: 432 };
    box(left, top, 480, 114, 22, tile);
    text(title, left + 24, top + 34, 24, type);
    text(value, left + 24, top + 68, 30, { ...type, weight: 600, color: ink, gap: -0.01 });
    text(note, left + 24, top + 97, 22, type);
  });

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('the picture is empty'))), 'image/png'),
  );
}

export const fileOf = (blob: Blob) => new File([blob], 'potuzhnopoliya.png', { type: 'image/png' });

export function canShare() {
  try {
    return navigator.canShare({ files: [fileOf(new Blob())] });
  } catch {
    return false;
  }
}

// To the downloads of this device.
export function keep(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileOf(blob).name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 20_000);
}
