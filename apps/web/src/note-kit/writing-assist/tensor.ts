export const TENSOR_HEIGHT = 48;
const MIN_RATIO = 320 / 48;

export interface LineTensor {
  data: Float32Array;
  width: number;
}

export function tensorWidths(w: number, h: number): { width: number; resized: number } {
  const ratio = Math.max(MIN_RATIO, w / h);
  const width = Math.floor(TENSOR_HEIGHT * ratio);
  return { width, resized: Math.min(width, Math.ceil((TENSOR_HEIGHT * w) / h)) };
}

function sourceIndex(target: number, scale: number, size: number): [number, number, number] {
  const at = Math.max(0, (target + 0.5) * scale - 0.5);
  const low = Math.min(Math.floor(at), size - 1);
  const high = Math.min(low + 1, size - 1);
  return [low, high, at - low];
}

function resizeBilinear(grey: ArrayLike<number>, w: number, h: number, outW: number, outH: number): Uint8Array {
  const out = new Uint8Array(outW * outH);
  const columns = Array.from({ length: outW }, (_, x) => sourceIndex(x, w / outW, w));
  for (let y = 0; y < outH; y++) {
    const [y0, y1, fy] = sourceIndex(y, h / outH, h);
    for (let x = 0; x < outW; x++) {
      const [x0, x1, fx] = columns[x] ?? [0, 0, 0];
      const top = (grey[y0 * w + x0] ?? 0) * (1 - fx) + (grey[y0 * w + x1] ?? 0) * fx;
      const bottom = (grey[y1 * w + x0] ?? 0) * (1 - fx) + (grey[y1 * w + x1] ?? 0) * fx;
      out[y * outW + x] = Math.round(top * (1 - fy) + bottom * fy);
    }
  }
  return out;
}

export function lineTensor(grey: ArrayLike<number>, w: number, h: number): LineTensor {
  const { width, resized } = tensorWidths(w, h);
  const pixels = resizeBilinear(grey, w, h, resized, TENSOR_HEIGHT);
  const plane = TENSOR_HEIGHT * width;
  const data = new Float32Array(3 * plane);
  for (let y = 0; y < TENSOR_HEIGHT; y++) {
    for (let x = 0; x < resized; x++) {
      const value = ((pixels[y * resized + x] ?? 0) / 255 - 0.5) / 0.5;
      for (let c = 0; c < 3; c++) data[c * plane + y * width + x] = value;
    }
  }
  return { data, width };
}
