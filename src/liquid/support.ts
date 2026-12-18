/**
 * Whether Liquid can be shown on this device. Its glass draws only with WebGPU, in a worker of its own
 * (`components/liquid-glass/lane/`), so Liquid is offered only where that works: a secure page, WebGPU
 * in a worker, a graphics adapter and device, and a canvas set up in the format the glass draws in.
 *
 * The answer for this visit comes from one of two places: the glass's own worker, when the page opens
 * with Liquid saved (`lane.ts` tells `setLiquidSupported`), or else a small check of its own in a
 * worker (`checkLiquidSupport`), started once the app is up. Until it has come, Liquid is not
 * offered (the theme menu adds it once it is known; nothing offered is ever taken back).
 *
 * The answer is also kept on the device (`LIQUID_GPU_KEY`), for the page's head on the next visit:
 * a page opened with Liquid saved on a device known to draw it shows Liquid's own background from its
 * first paint, as before; one known not to draw it, or without WebGPU at all, opens in the default
 * theme without a glimpse of Liquid; one not known yet waits behind the default theme's background.
 *
 * The theme engine asks it as Liquid's device check (`theme.ts`), only in builds that have the theme.
 */
import { LIQUID_GPU_KEY } from "./constants";

/** This visit's answer: null until known. The first answer stands (a GPU that gives out mid-visit is not handled). */
let known: boolean | null = null;
const listeners = new Set<() => void>();

/** This visit's answer (for `useSyncExternalStore`, with `watchLiquidSupport`): null until known. */
export const liquidSupported = () => known;
export function watchLiquidSupport(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What the glass's worker or the check found; kept on the device for the next visit's first paint. */
export function setLiquidSupported(ok: boolean) {
  if (known !== null) return;
  rememberedLiquidSupport();
  known = ok;
  try {
    localStorage.setItem(LIQUID_GPU_KEY, ok ? "1" : "0");
  } catch {
    /* (No storage: the next visit asks again.) */
  }
  for (const listener of [...listeners]) listener();
}

/** What this device answered on an earlier visit (null: never asked). Read once, before this visit's answer is kept. */
let remembered: boolean | null | undefined;
export function rememberedLiquidSupport(): boolean | null {
  if (remembered !== undefined) return remembered;
  try {
    const saved = typeof localStorage === "undefined" ? null : localStorage.getItem(LIQUID_GPU_KEY);
    remembered = saved === "1" ? true : saved === "0" ? false : null;
  } catch {
    remembered = null;
  }
  return remembered;
}

/**
 * What can be asked at once: a secure page with WebGPU, workers, and canvases that can be handed to
 * one (the glass's lane needs each). False: Liquid cannot draw here, whatever else is asked.
 */
export function liquidCould(): boolean {
  if (typeof window === "undefined" || !window.isSecureContext || !("gpu" in navigator)) return false;
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return false;
  return typeof HTMLCanvasElement.prototype.transferControlToOffscreen === "function" && typeof OffscreenCanvas.prototype.transferToImageBitmap === "function";
}

/**
 * Whether the app shows a saved Liquid now: known to draw on this visit, or (not known yet) known to
 * on an earlier one. A page whose answer has yet to come shows the default theme meanwhile (behind
 * the curtain, see `entry.ts`).
 */
export const liquidShowable = () => known === true || (known === null && rememberedLiquidSupport() === true && liquidCould());

/**
 * The check (in a worker, as the glass draws): WebGPU there, an adapter (asked again a moment later
 * if none, as the glass asks), a device, and a canvas set up in the format the glass uses.
 */
const CHECK = `(async () => {
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  try {
    const gpu = self.navigator.gpu;
    if (!gpu) return postMessage(false);
    const adapterOnce = () => gpu.requestAdapter().catch(() => null);
    const adapter = (await adapterOnce()) || (await pause(200).then(adapterOnce));
    const device = adapter && (await adapter.requestDevice().catch(() => null));
    if (!device) return postMessage(false);
    const ctx = new OffscreenCanvas(1, 1).getContext("webgpu");
    ctx.configure({ device, format: gpu.getPreferredCanvasFormat(), alphaMode: "premultiplied" });
    ctx.getCurrentTexture();
    device.destroy();
    postMessage(true);
  } catch (e) {
    postMessage(false);
  }
})();`;

let checking = false;
/** Asks once whether Liquid can draw here (unless this visit already knows). The theme menu offers Liquid once it can. */
export function checkLiquidSupport() {
  if (known !== null || checking) return;
  if (!liquidCould()) return setLiquidSupported(false);
  checking = true;
  let worker: Worker;
  let url = "";
  try {
    url = URL.createObjectURL(new Blob([CHECK], { type: "text/javascript" }));
    worker = new Worker(url);
  } catch {
    if (url) URL.revokeObjectURL(url);
    return setLiquidSupported(false);
  }
  const done = (ok: boolean) => {
    worker.terminate();
    URL.revokeObjectURL(url);
    setLiquidSupported(ok);
  };
  worker.onmessage = (e: MessageEvent<boolean>) => done(e.data === true);
  worker.onerror = () => done(false);
}
