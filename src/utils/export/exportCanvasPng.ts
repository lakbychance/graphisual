/**
 * PNG Export utility for Canvas renderer
 * Directly exports the canvas element to PNG
 */

import { gridLook } from '@/theme/grid';
import { canvasPainted, paintCanvas } from '@/hooks/useCanvasRenderLoop';

interface ExportCanvasPngOptions {
  /** Filename for the downloaded PNG (default: 'graph.png') */
  filename?: string;
  /** Scale factor for high-DPI export (default: 2) */
  scale?: number;
}

/**
 * Under a theme's depth the canvas leaves the board's own surface (its depth) showing through it: a
 * picture has the paper alone, so its frame is painted again on the paper, as large as the canvas
 * (`paintCanvas`, flat). Otherwise none: the canvas itself.
 */
function flatCopy(canvasElement: HTMLCanvasElement): HTMLCanvasElement | null {
  const frame = canvasPainted.get(canvasElement);
  if (!gridLook().depth || !frame) return null;
  const copy = document.createElement('canvas');
  copy.width = canvasElement.width;
  copy.height = canvasElement.height;
  const ctx = copy.getContext('2d');
  if (!ctx) return null;
  const dpr = canvasElement.width / frame.width;
  ctx.scale(dpr, dpr);
  paintCanvas(ctx, frame, dpr, true);
  return copy;
}

/**
 * Export the Canvas element as a PNG image
 *
 * @param canvasElement - The canvas element to export
 * @param options - Export options
 */
export async function exportCanvasPng(
  canvasElement: HTMLCanvasElement,
  options: ExportCanvasPngOptions = {}
): Promise<void> {
  const { filename = 'graph.png', scale = 2 } = options;

  // Get current canvas dimensions
  const width = canvasElement.clientWidth;
  const height = canvasElement.clientHeight;

  // Create a new canvas with scaled dimensions for high-quality output
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width * scale;
  exportCanvas.height = height * scale;

  const ctx = exportCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to get canvas context');
  }

  // Scale up for high-DPI export
  ctx.scale(scale, scale);

  // Draw the original canvas content
  // Note: This copies the current rendered state
  ctx.drawImage(flatCopy(canvasElement) ?? canvasElement, 0, 0, width, height);

  // Convert to PNG blob and download
  await new Promise<void>((resolve, reject) => {
    exportCanvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to create PNG blob'));
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Clean up the object URL after a short delay
      setTimeout(() => URL.revokeObjectURL(url), 100);
      resolve();
    }, 'image/png');
  });
}
