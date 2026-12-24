/**
 * The kit's glass for each kind of control, as the ui-sdk wrappers take it (`GlassKit`, in
 * `components/ui-sdk/glass.ts`). Each part is the kit's own component, used as the kit's demo uses
 * it: the wrappers keep the app's behaviour, keyboard and accessible names, and put this glass in.
 */
import { Field } from "@ui-sdk/react/field";
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { getGlassEngine, pace, PULL, QUICK_PACE, rubberBand, stepSpring } from "@/components/liquid-glass/engine";
import { GlassCardGlass } from "@/components/liquid-glass/glass-card";
import { INPUT_SHAKE } from "@/components/liquid-glass/glass-input";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass/glass-layer";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import {
  GlassPopupAnchor,
  GlassPopupSurface,
  SURFACE_CARD,
  useGlassPopup,
  type GlassPopup,
} from "@/components/liquid-glass/glass-popup";
import { RangeSlider as KitSlider } from "@/components/liquid-glass/controls/RangeSlider";
import { Switch as KitSwitch } from "@/components/liquid-glass/controls/Switch";
import { voiceSlide, voiceTurn } from "./sounds";
import {
  GlassBodyContext,
  GlassPlaceContext,
  GlassPopupScopeContext,
  type GlassBodyHandle,
  type GlassCheckboxProps,
  type GlassFrostKind,
  type GlassKit,
  type GlassPopupHandle,
  type GlassPopupKind,
  type GlassSheetMotion,
  type GlassPopupScope,
  type GlassQueue,
  type GlassSliderProps,
  type GlassSurfaceProps,
  type GlassSwitchProps,
} from "@/components/ui-sdk/glass";

/**
 * A body of glass (a toolbar, a strip of keys): GlassButtonGroup's clear glass, the kit's own
 * optics, springs and pull. When its keys open popups it is their anchor, as a GlassButtonGroup is
 * under a GlassDropdownMenu: GlassPopupAnchor in place of its layer, the same glass at rest (the
 * button's tint, 0.6, is the layer's), out of which the popup's surface swells, and which holds
 * still while that popup is open. The kit's anchor serves one popup: the body's is the one that
 * last opened (`claim`), else the first of its keys'.
 */
function Body({ children }: { children?: ReactNode }) {
  const [popups, setPopups] = useState<readonly GlassPopupHandle[]>([]);
  const [claimed, setClaimed] = useState<GlassPopupHandle | null>(null);
  const body = useMemo<GlassBodyHandle>(
    () => ({
      register: (popup) => {
        setPopups((all) => [...all, popup]);
        return () => {
          setPopups((all) => all.filter((p) => p !== popup));
          setClaimed((was) => (was === popup ? null : was));
        };
      },
      claim: setClaimed,
    }),
    [],
  );
  const anchor = claimed ?? popups[0] ?? null;
  return (
    <>
      {anchor ? <GlassPopupAnchor popup={kitPopup(anchor)} /> : <GlassLayer material="clear" />}
      <GlassPlaceContext value="body">
        <GlassBodyContext value={body}>{children}</GlassBodyContext>
      </GlassPlaceContext>
    </>
  );
}

/**
 * One popup's glass, as the kit makes each kind: a menu its button grows into (GlassMenu), a
 * select whose list swells out of its button (GlassSelect), a popover its button unfolds into
 * (GlassPopover), handed up to the popup's scope (`PopupScope`). Out of a body of glass (`body`),
 * every kind swells out of the whole body, as GlassDropdownMenu's list does out of a
 * GlassButtonGroup; the popup is registered with that body.
 */
const OPENINGS = {
  menu: { opening: "grow" },
  select: { matchWidth: true },
  popover: { opening: "morph", from: "bottom" },
} as const;
const OUT_OF_BODY = { opening: "stretch" } as const;

function PopupMaker({
  kind,
  body: inBody,
  onPopup,
}: {
  kind: GlassPopupKind;
  body?: boolean;
  onPopup: (popup: GlassPopupHandle | null) => void;
}) {
  const popup = useGlassPopup(inBody ? OUT_OF_BODY : OPENINGS[kind]);
  const body = use(GlassBodyContext);
  useEffect(() => {
    onPopup(popup as unknown as GlassPopupHandle);
    return () => onPopup(null);
  }, [popup, onPopup]);
  useEffect(() => (inBody && body ? body.register(popup as unknown as GlassPopupHandle) : undefined), [inBody, body, popup]);
  return null;
}

/** The kit's own distance from the control: GlassMenuContent's, GlassSelect's, a popover edge on edge, and GlassDropdownMenuContent's out of a group. */
const SIDE_OFFSETS = { menu: 8, select: 12, popover: 0 } as const;
const OUT_OF_BODY_OFFSET = 12;

/**
 * The surface's share of a body's popup: it claims the body's glass as it comes, and again each
 * time the popup opens. A popup whose content stays on the page while shut (a select's list) opens
 * many times in one life, so the claim also follows its content's `data-open` (a mark beside the
 * glass, in the content, watches it): else the last popup opened kept the glass, and the select's
 * options, which only arrive with it, never came.
 */
function BodySurface({ popup, body }: { popup: GlassPopupHandle; body: GlassBodyHandle }) {
  useLayoutEffect(() => body.claim(popup), [body, popup]);
  const watch = useCallback(
    (mark: HTMLSpanElement | null) => {
      const content = mark?.parentElement;
      if (!content) return;
      let open = false;
      const check = () => {
        const now = content.hasAttribute("data-open");
        if (now && !open) body.claim(popup);
        open = now;
      };
      check();
      const watcher = new MutationObserver(check);
      watcher.observe(content, { attributeFilter: ["data-open"] });
      return () => watcher.disconnect();
    },
    [body, popup],
  );
  return (
    <>
      <GlassPopupSurface popup={kitPopup(popup)} />
      <span ref={watch} hidden aria-hidden="true" data-glass-skip="" />
    </>
  );
}

const kitPopup = (handle: GlassPopupHandle) => handle as unknown as GlassPopup;

/** The trigger's share of its popup's glass (GlassPopupAnchor), counted while it is on the page. */
function PopupAnchor({ scope, popup }: { scope: GlassPopupScope; popup: GlassPopupHandle }) {
  const { setAnchors } = scope;
  useEffect(() => {
    setAnchors((n) => n + 1);
    return () => setAnchors((n) => n - 1);
  }, [setAnchors]);
  return <GlassPopupAnchor popup={kitPopup(popup)} />;
}

/** A button on its own: GlassButton's clear glass, or the anchor of the popup it opens. */
function ButtonGlass() {
  const scope = use(GlassPopupScopeContext);
  if (scope?.popup) return <PopupAnchor scope={scope} popup={scope.popup} />;
  return <GlassLayer material="clear" />;
}

/**
 * The glass on a popup's surface, and the attributes its content takes: the kit's popup surface
 * when its button is the anchor (a popover then lies edge on edge with its button, growing away
 * from it, as the kit's `over="edge"` popover does), or when its button is a key of a body of glass
 * (swelling out of that body, as GlassDropdownMenuContent does out of a group), else the card a surface beside its control
 * wears (`SURFACE_CARD`, a menu's submenu in the kit). Inside it, no button anchors this popup.
 */
function Surface({
  kind,
  point,
  at,
  children,
}: {
  kind: GlassPopupKind;
  point?: boolean;
  at?: { x: number; y: number };
  children: (surface: { props: GlassSurfaceProps; glass: ReactNode; queue?: GlassQueue }) => ReactNode;
}) {
  const scope = use(GlassPopupScopeContext);
  if (at) return <PointSurface at={at}>{children}</PointSurface>;
  const popup = !point && scope?.popup && (scope.anchors > 0 || scope.body) ? scope.popup : null;
  // Items arrive one after another where the kit's popup of the kind queues them: GlassSelect's
  // options, and GlassDropdownMenuContent's children out of a group. GlassMenu's arrive together.
  const queue: GlassQueue | undefined = !popup ? undefined : kind === "select" ? "options" : kind === "menu" && scope?.body ? "children" : undefined;
  const surface: { props: GlassSurfaceProps; glass: ReactNode } = popup && scope?.body
    ? {
        props: { "data-glass-popup": "", "data-glass-skip": "", sideOffset: OUT_OF_BODY_OFFSET },
        glass: <BodySurface popup={popup} body={scope.body} />,
      }
    : popup
    ? {
        props: {
          "data-glass-popup": "",
          "data-glass-skip": "",
          // The kit's own distance from its button: GlassMenuContent's, GlassSelect's, and a
          // popover edge on edge (`OVER_EDGE` of glass-popup.tsx, in `liquid.css`).
          sideOffset: SIDE_OFFSETS[kind],
          ...(kind === "popover" ? { "data-glass-over": "edge" as const } : null),
        },
        glass: <GlassPopupSurface popup={kitPopup(popup)} />,
      }
    : {
        props: { "data-glass-host": "", "data-glass-card": "" },
        glass: <GlassCardGlass {...SURFACE_CARD} />,
      };
  return <GlassPopupScopeContext value={null}>{children({ ...surface, queue })}</GlassPopupScopeContext>;
}

/** The spot a surface grows out of: this wide (px), round, so the glass starts as a dot. */
const SPOT = 2;
const OUT_OF_POINT = { opening: "grow" } as const;

/**
 * A surface anchored to a point of the page (the tapped spot of an edge, a node): the kit's
 * growing popup (GlassMenu's, `opening: "grow"`), whose control is that spot. The kit's popup
 * grows out of its button's outline; here the button is a dot at the point, which nothing presses
 * and no one sees shut (the surface is on the page only while it is open, opening or closing), so
 * the glass grows out of the tapped spot and shrinks back into it. The dot follows the point.
 */
function PointSurface({
  at,
  children,
}: {
  at: { x: number; y: number };
  children: (surface: { props: GlassSurfaceProps; glass: ReactNode; queue?: GlassQueue }) => ReactNode;
}) {
  const popup = useGlassPopup(OUT_OF_POINT);
  return (
    <GlassPopupScopeContext value={null}>
      {createPortal(
        <span
          aria-hidden="true"
          data-glass-host=""
          data-glass-spot=""
          style={{ position: "fixed", left: at.x - SPOT / 2, top: at.y - SPOT / 2, width: SPOT, height: SPOT, borderRadius: 9999, pointerEvents: "none" }}
        >
          <GlassPopupAnchor popup={popup} />
        </span>,
        document.body,
      )}
      {children({ props: { "data-glass-popup": "", "data-glass-skip": "" }, glass: <GlassPopupSurface popup={popup} /> })}
    </GlassPopupScopeContext>
  );
}

function Lens({ value, disabled, options }: { value: string | number | null; disabled?: boolean; options?: string }) {
  return <GlassLens value={value} disabled={disabled} options={options} />;
}

/**
 * The kit's canvas controls in their dark palette (Liquid is a dark page), named around them
 * (`data-glass-palette`) rather than by a `data-theme` of their own, which would bring another
 * theme's tokens in. They have no label of their own: the app's labels name them.
 */
function Dark({ children, ref }: { children: ReactNode; ref?: Ref<HTMLSpanElement> }) {
  return (
    <span ref={ref} data-glass-palette="dark" style={{ display: "contents" }}>
      {children}
    </span>
  );
}

// The kit's canvas controls are voiced here, in Liquid's sound (`sounds.ts`): our press physics
// voices only the controls it draws itself.
function SwitchGlass({ checked, onChange, disabled, name, control }: GlassSwitchProps) {
  const here = useRef<HTMLSpanElement>(null);
  return (
    <Dark ref={here}>
      <KitSwitch
        checked={checked}
        onChange={(on, cause) => {
          if (here.current) voiceTurn(here.current, on);
          onChange(on, cause);
        }}
        disabled={disabled}
        name={name}
        controlProps={control}
        label=""
        size="sm"
      />
    </Dark>
  );
}

/**
 * An on/off choice is the kit's glass switch, as iOS has no checkbox (the owner's decision,
 * 2026-12-18: Generate's Directed and Weighted). The app's id and accessible name are passed through.
 */
function CheckboxGlass({ checked, onChange, disabled, name, control }: GlassCheckboxProps) {
  return <SwitchGlass checked={checked} onChange={onChange} disabled={disabled} name={name} control={control} />;
}

function SliderGlass({ value, onChange, min, max, step, disabled, name, thumbLabel }: GlassSliderProps) {
  const here = useRef<HTMLSpanElement>(null);
  // The words just before a slider (the app's row: its label and number, a run's marks) are marked
  // for `liquid.css`, which lifts them over the slider's touch strip on a touch screen.
  useLayoutEffect(() => {
    const row = here.current?.closest("[data-glass-control]")?.previousElementSibling;
    if (!row) return;
    row.setAttribute("data-glass-slider-label", "");
    return () => row.removeAttribute("data-glass-slider-label");
  }, []);
  return (
    <Dark ref={here}>
      <KitSlider
        value={value}
        onChange={(next, cause) => {
          if (here.current && next !== value) voiceSlide(here.current);
          onChange(next, cause);
        }}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        name={name}
        label=""
        showValue={false}
        thumbLabel={thumbLabel}
        size="sm"
      />
    </Dark>
  );
}

/**
 * A frost that is all frost (the kit's card and field: `frostMix` 1) has the engine paint a small
 * picture of the page for that glass alone, again whenever the glass is asked to draw: one more
 * picture of the board for every frosted panel, pill and box, on each frame a sheet is dragged.
 * A thousandth of the sharp page let through (far under one level of any colour) makes it read
 * the one picture all the other glass shares, taken only when the page behind changes.
 */
const SHARED_FROST = 0.999;
const CARD_READS_SHARED: GlassOptics = { frostMix: SHARED_FROST };

/**
 * The kit's field glass (GlassInput's, `glass-input.tsx` of the kit, which is Search's): Button's
 * glass with a frosted face that takes a quarter of the kit's light, a hairline of dark on its
 * very edge, vivid colour through it and Card's shadow, under a 74% tint and a 3.5 px frost. The
 * kit's own values, word for word; no droplet (a field of the app's has no clear button).
 */
const FIELD_OPTICS: GlassOptics = {
  outlineColor: "#000000",
  outlineAlpha: 0.13,
  outlineWidth: 0.85,
  inner: 0.25,
  reflection: 0.25,
  caustic: 0.25,
  rim: 0.75,
  mirror: 0.25,
  saturation: 2,
  shadow: 1.74,
  shadowSoftness: 4.17,
  shadowOffset: 1.82,
  shadowFlush: true,
  frostMix: SHARED_FROST,
};
const FIELD = { tint: 0.74, blur: 3.5 };


/**
 * GlassInput's shake of a value that fails its check, for a field of the app's in the kit's field
 * glass: the kit's own effect (`glass-input.tsx`), its steps, time and curve (INPUT_SHAKE), on the
 * same occasions (the input's `invalid` event, and `aria-invalid` turning true), moving the same
 * thing (the Field the input is in, else the field itself). Not with reduced motion.
 */
function FieldShake() {
  const [mark, setMark] = useState<HTMLSpanElement | null>(null);
  useEffect(() => {
    const glass = mark?.parentElement;
    const input = glass?.querySelector("input");
    const el = glass?.closest<HTMLElement>('[data-slot="field"]') ?? glass;
    if (!el || !input) return;
    let running: Animation | undefined;
    const play = () => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      if (running?.playState === "running" && Number(running.currentTime ?? 0) < 60) return;
      running?.cancel();
      running = el.animate(
        INPUT_SHAKE.x.map((x) => ({ transform: `translateX(${x}px)`, easing: INPUT_SHAKE.ease })),
        { duration: INPUT_SHAKE.ms },
      );
      // (On the frame it was asked for, as the kit starts it.)
      const time = document.timeline.currentTime;
      if (time !== null) running.startTime = time;
    };
    let was = input.getAttribute("aria-invalid") === "true";
    const watch = new MutationObserver(() => {
      const now = input.getAttribute("aria-invalid") === "true";
      if (now && !was) play();
      was = now;
    });
    watch.observe(input, { attributes: true, attributeFilter: ["aria-invalid"] });
    input.addEventListener("invalid", play);
    return () => {
      watch.disconnect();
      input.removeEventListener("invalid", play);
      running?.cancel();
    };
  }, [mark]);
  return <span ref={setMark} hidden />;
}

/**
 * UI SDK's Field around a box of the app's whose value the app itself checks: the box shakes when
 * the value is refused (`FieldShake`, the kit's own shake). The app shows the message itself.
 */
function CheckedField({ invalid, children }: { invalid: boolean; children: ReactNode }) {
  return (
    <Field invalid={invalid} className="gs-field w-fit">
      {children}
    </Field>
  );
}

/**
 * Frosted glass for what holds content: GlassCard's own glass and drop shadow with the kit's
 * defaults (a 3 px frost under 62% of a dark grey, a white line inside the rim, still under the
 * pointer), or GlassInput's field glass (still too: a field is a surface).
 */
function Frost({ kind }: { kind: GlassFrostKind }) {
  if (kind === "field")
    return (
      <>
        <GlassLayer material="clear" tint={FIELD.tint} blur={FIELD.blur} swell={false} optics={FIELD_OPTICS} />
        <FieldShake />
      </>
    );
  return <GlassCardGlass optics={CARD_READS_SHARED} />;
}

/**
 * A sheet of glass between two ends, moved as the kit moves glass that is pulled (PULL in
 * engine.ts, its numbers unchanged): past an end it follows through the kit's rubber band, as far
 * as the kit lets its larger glass be pulled; let go, it comes to rest on the spring pulled glass
 * swings back on, at the theme's tempo.
 */
const SHEET: GlassSheetMotion = {
  stretch: (over) => rubberBand(over, PULL.reachMax, PULL.resistance),
  settle: (spring, target, dt) => {
    const moving = stepSpring(spring, target, { omega: ((2 * Math.PI) / PULL.release) * pace(QUICK_PACE.pull), zeta: 1 - PULL.releaseBounce }, dt);
    if (moving && (Math.abs(spring.x - target) > 0.25 || Math.abs(spring.v) > 4)) return true;
    spring.x = target;
    spring.v = 0;
    return false;
  },
  drive: (step) => {
    const engine = getGlassEngine();
    if (engine) return engine.drive(step);
    // (No glass to draw: the browser's own frames.)
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      frame = step(dt) ? requestAnimationFrame(tick) : 0;
    });
    return () => cancelAnimationFrame(frame);
  },
  moved: (sheet) => {
    sheet.dispatchEvent(new Event("glass-measure"));
    for (const host of sheet.querySelectorAll("[data-glass-host]")) host.dispatchEvent(new Event("glass-measure"));
  },
};

export const KIT: GlassKit = {
  sheet: SHEET,
  CheckedField,
  Body,
  Button: ButtonGlass,
  Lens,
  Switch: SwitchGlass,
  Checkbox: CheckboxGlass,
  Slider: SliderGlass,
  Frost,
  PopupMaker,
  Surface,
};
