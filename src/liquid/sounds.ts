/**
 * Liquid's own sound: the `blend` kit, named after its sound and added to the controls' sound engine
 * (`addSoundKit`, press-sound.ts); the Liquid block of tokens.css names it. Soft, rounded drops on
 * still water ("plip": a quick pitch glide over a gentle low body) for presses, menus and menu rows;
 * rounder, smaller bubbles (one tone gliding through the middle of the range, the owner's pick of
 * 2026-12-24) for switches, checkboxes, sliders, tabs and segments.
 *
 * The kit tells the controls apart by the element touched: a key, the button of a menu (opening
 * or closing it), a tab or segment, a toggle, switch or checkbox (going on or off), a menu row, a
 * slider detent. Pairs mirror each other: going on and opening rise, going off and closing fall.
 *
 * Every sound is computed once, sample by sample, when the page has a moment to spare; a press then
 * only starts a buffer (two audio nodes), so it costs less script than the other themes' kits and
 * never waits. At most four sounds ring at once: the oldest gives way with a short fade. The kit
 * comes with Liquid's glass code: a page whose glass code cannot load plays no sound.
 */
import { DISABLED, KEYS } from "@/components/ui-sdk/press-physics";
import { addSoundKit, playPressSound, type SoundEvent } from "@/components/ui-sdk/press-sound";

/** The sample rate the sounds are computed at (the audio engine resamples if its own differs). */
const RATE = 48000;

type Voice = "press" | "release" | "open" | "close" | "select" | "on" | "off" | "choose" | "tick";

/** One sine partial: frequency in Hz (gliding from `f` toward `to`, time constant `glide` s), amplitude, decay time constant `tau` s, start `at` s. */
interface Partial {
  f: number;
  to?: number;
  glide?: number;
  a: number;
  tau: number;
  at?: number;
}

/** A sound: its partials, the attack each one starts with (s), and its peak before the engine's master gain. */
interface Sound {
  partials: Partial[];
  attack: number;
  peak: number;
}

const sound = (peak: number, attack: number, ...partials: Partial[]): Sound => ({ partials, attack, peak });

/**
 * Drops for presses, menus and menu rows: one round tone whose pitch glides (up for a press, a
 * "plip", and for opening; down for closing), over a soft low body for the heavier ones. Bubbles
 * for tabs, segments, switches, checkboxes and sliders: a quick rising "blip" for a tab or segment
 * (a little bright one just after it), a wider glide rising for on and falling for off (over a
 * soft low body), and the smallest bubble for a slider step.
 */
const BLEND: Record<Voice, Sound> = {
  press: sound(0.23, 0.002, { f: 480, to: 880, glide: 0.012, a: 1, tau: 0.024 }, { f: 240, a: 0.35, tau: 0.012 }),
  release: sound(0.066, 0.002, { f: 700, to: 1100, glide: 0.008, a: 1, tau: 0.016 }),
  open: sound(
    0.16,
    0.002,
    { f: 380, to: 1050, glide: 0.035, a: 1, tau: 0.042 },
    { f: 190, a: 0.3, tau: 0.02 },
    { f: 900, to: 1400, glide: 0.01, a: 0.45, tau: 0.02, at: 0.075 },
  ),
  close: sound(
    0.135,
    0.002,
    { f: 1050, to: 400, glide: 0.035, a: 1, tau: 0.04 },
    { f: 200, a: 0.3, tau: 0.02, at: 0.03 },
  ),
  choose: sound(0.127, 0.002, { f: 560, to: 980, glide: 0.01, a: 1, tau: 0.026 }, { f: 280, a: 0.3, tau: 0.014 }),
  select: sound(
    0.13,
    0.003,
    { f: 560, to: 1180, glide: 0.016, a: 1, tau: 0.03 },
    { f: 1500, to: 2100, glide: 0.006, a: 0.18, tau: 0.01, at: 0.03 },
  ),
  on: sound(0.125, 0.003, { f: 460, to: 1380, glide: 0.024, a: 1, tau: 0.036 }, { f: 230, a: 0.22, tau: 0.016 }),
  off: sound(0.125, 0.003, { f: 1380, to: 520, glide: 0.024, a: 1, tau: 0.034 }, { f: 260, a: 0.25, tau: 0.016, at: 0.022 }),
  tick: sound(0.036, 0.0015, { f: 820, to: 1320, glide: 0.005, a: 1, tau: 0.009 }),
};

/** The sound's samples: every partial from zero, its tail faded to exactly zero, scaled to its peak. */
function render({ partials, attack, peak }: Sound): Float32Array<ArrayBuffer> {
  let end = 0;
  for (const p of partials) end = Math.max(end, (p.at ?? 0) + p.tau * 7);
  const n = Math.ceil(end * RATE);
  const out = new Float32Array(n);
  for (const p of partials) {
    const start = Math.round((p.at ?? 0) * RATE);
    let phase = 0;
    for (let i = start; i < n; i++) {
      const t = (i - start) / RATE;
      const f = p.to === undefined ? p.f : p.to + (p.f - p.to) * Math.exp(-t / (p.glide ?? 0.01));
      const rise = t < attack ? Math.sin(((t / attack) * Math.PI) / 2) ** 2 : 1;
      out[i] += p.a * rise * Math.exp(-t / p.tau) * Math.sin(phase);
      phase += (2 * Math.PI * f) / RATE;
    }
  }
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(out[i]));
  const fade = Math.max(0.006, end * 0.12);
  for (let i = 0; i < n; i++) {
    const left = (n - 1 - i) / RATE;
    out[i] *= ((left < fade ? Math.sin(((left / fade) * Math.PI) / 2) ** 2 : 1) * peak) / top;
  }
  return out;
}

const samples = new Map<Sound, Float32Array<ArrayBuffer>>();
const samplesOf = (s: Sound) => {
  let data = samples.get(s);
  if (!data) samples.set(s, (data = render(s)));
  return data;
};
const buffers = new WeakMap<BaseAudioContext, Map<Sound, AudioBuffer>>();

/** The sounds ringing now, oldest first, and when each ends. */
let ringing: { src: AudioBufferSourceNode; gain: GainNode; ends: number }[] = [];
const MAX_RINGING = 4;

function play(ac: AudioContext, out: AudioNode, s: Sound, strength: number, delay = 0) {
  let own = buffers.get(ac);
  if (!own) buffers.set(ac, (own = new Map()));
  let buffer = own.get(s);
  if (!buffer) {
    const data = samplesOf(s);
    buffer = ac.createBuffer(1, data.length, RATE);
    buffer.copyToChannel(data, 0);
    own.set(s, buffer);
  }
  // As in the other kits: a harder contact is louder and a little lower; repeats are never identical.
  const hard = Math.max(0.2, Math.min(1.4, strength));
  const rate = (1.1 - 0.1 * hard) * (1 + (Math.random() - 0.5) * 0.03);
  const now = ac.currentTime;
  ringing = ringing.filter((r) => r.ends > now);
  if (ringing.length >= MAX_RINGING) {
    const oldest = ringing.shift()!;
    oldest.gain.gain.setValueAtTime(oldest.gain.gain.value, now);
    oldest.gain.gain.setTargetAtTime(0, now, 0.004);
    oldest.src.stop(now + 0.03);
  }
  const src = ac.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  const gain = ac.createGain();
  gain.gain.value = hard;
  src.connect(gain).connect(out);
  src.start(now + delay);
  ringing.push({ src, gain, ends: now + delay + buffer.duration / rate });
}

const MENU_ROWS = '.gs-menu-item, [role^="menuitem"]';
const CHOICES = '.gs-tab, .gs-segmented-item, [role="tab"], [role="radio"], [data-glass-option]';
const TOGGLES = "[aria-pressed], [aria-checked]";
const isOn = (el: Element) => el.getAttribute("aria-pressed") === "true" || el.getAttribute("aria-checked") === "true";

/** Which way a glass switch or checkbox is being turned, while it is voiced (`voiceTurn`). */
let turning: "on" | "off" | null = null;
/**
 * A press the glass handed on to a menu's button (an untrusted pointerdown, `glass-popup.tsx`: it
 * holds a mouse press on a closed menu's button and passes it on around the release), seen by
 * `voiceGlassPresses` just before the controls hear it; and the last menu row voiced (when,
 * `performance.now()`).
 */
let handedOn: { el: Element; at: number } | null = null;
let chosen: { el: Element; at: number } | null = null;

/** The sound for `event` on `element` (a latch is voiced before the control changes: on now means going off). */
function voiceOf(event: SoundEvent, el: Element): Voice | null {
  switch (event) {
    case "down":
      if (!el.hasAttribute("aria-haspopup")) return "press";
      if (el.getAttribute("aria-expanded") === "true") return "close";
      // The press the glass hands on opens the menu the real press already voiced.
      if (handedOn?.el === el && performance.now() - handedOn.at < 50) {
        handedOn = null;
        return null;
      }
      return "open";
    case "up":
      // The button of a menu speaks once, as the menu opens or closes.
      return el.hasAttribute("aria-haspopup") ? null : "release";
    case "tick":
      return "tick";
    case "latch":
      if (turning) return turning;
      if (el.matches(MENU_ROWS)) {
        chosen = { el, at: performance.now() };
        return "choose";
      }
      if (el.matches(CHOICES)) return "select";
      if (el.matches(TOGGLES)) return isOn(el) ? "off" : "on";
      return "choose";
  }
}

addSoundKit("blend", (ac, out, event, element, strength) => {
  const voice = voiceOf(event, element);
  if (voice) play(ac, out, BLEND[voice], strength);
  const tap = passedOn;
  if (tap?.el === element && event === "down") {
    passedOn = null;
    if (voice === "press" && performance.now() - tap.at < 500) play(ac, out, BLEND.release, strength, tap.delay);
  }
});

/**
 * A plain key's tap passed on to it (`voiceTap`): its release, due `delay` seconds after its press,
 * as the finger's own tap had them; noted when (`performance.now()`), as the press may sound a
 * moment late (the audio engine waking).
 */
let passedOn: { el: Element; delay: number; at: number } | null = null;

/**
 * A finger's tap beside a control, passed on to it (`tap-slop.ts`), is voiced as a tap on it would
 * be, just before the control is clicked: a key's press and, as long after it as the finger was
 * down (`held`, ms), its release (a menu's button: its opening or closing alone); a tab's or a menu
 * row's latch. A switch is voiced by its own change (`voiceTurn`).
 */
export function voiceTap(control: Element, held = 0) {
  if (control.matches('[role="switch"]')) return;
  if (!control.matches(KEYS)) return playPressSound(control, "latch");
  passedOn = { el: control, delay: Math.max(0, held) / 1000, at: performance.now() };
  playPressSound(control, "down");
}

/** A glass switch or checkbox was turned (`on`: its new state), voiced as a latch going that way. */
export function voiceTurn(element: Element, on: boolean) {
  turning = on ? "on" : "off";
  playPressSound(element, "latch");
  turning = null;
}

/**
 * What our press physics misses under the glass, voiced while the theme is on (returns the way to
 * stop): the glass's tabs and segments (`data-glass-option`, the kit's own), as they are pressed by
 * pointer or by Enter / Space; and a menu row chosen with a mouse, which the physics takes for the
 * release of the menu's button that the glass handed on (a row it did voice is not voiced again).
 * It also notes the press the glass hands on to a menu's button, so that one opening is one sound.
 */
export function voiceGlassPresses(): () => void {
  const option = (target: EventTarget | null) => {
    const found = (target as Element | null)?.closest?.("[data-glass-option]");
    if (found && !found.matches(DISABLED)) playPressSound(found, "latch");
  };
  const down = (event: PointerEvent) => event.button === 0 && option(event.target);
  const handed = (event: PointerEvent) => {
    const button = event.isTrusted ? null : (event.target as Element | null)?.closest?.("[aria-haspopup]");
    if (button) handedOn = { el: button, at: performance.now() };
  };
  const key = (event: KeyboardEvent) => !event.repeat && (event.key === "Enter" || event.key === " ") && option(event.target);
  const up = (event: PointerEvent) => {
    const row = event.button === 0 ? (event.target as Element | null)?.closest?.(MENU_ROWS) : null;
    if (!row || row.matches(DISABLED) || (chosen?.el === row && performance.now() - chosen.at < 100)) return;
    playPressSound(row, "latch");
  };
  const options = { capture: true, passive: true } as const;
  window.addEventListener("pointerdown", handed, options);
  document.addEventListener("pointerdown", down, options);
  document.addEventListener("keydown", key, options);
  document.addEventListener("pointerup", up, options);
  return () => {
    window.removeEventListener("pointerdown", handed, options);
    document.removeEventListener("pointerdown", down, options);
    document.removeEventListener("keydown", key, options);
    document.removeEventListener("pointerup", up, options);
  };
}

/** Slider detents closer together than this are merged, as for the other themes' sliders. */
const TICK_GAP_MS = 28;
let lastTick = 0;
/** A glass slider moved to a new value: one detent. */
export function voiceSlide(element: Element) {
  const now = performance.now();
  if (now - lastTick < TICK_GAP_MS) return;
  lastTick = now;
  playPressSound(element, "tick");
}

// Every sound is ready before it is first asked for: computed one at a time (about a millisecond
// each) when the page has a moment to spare.
Object.values(BLEND).forEach((s, i) => {
  const task = () => samplesOf(s);
  if (typeof requestIdleCallback === "function") requestIdleCallback(task, { timeout: 3000 + i * 100 });
  else setTimeout(task, 500 + i * 60);
});
