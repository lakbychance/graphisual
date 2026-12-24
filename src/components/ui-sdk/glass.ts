import { createContext, type ComponentType, type ReactNode } from "react";

/**
 * The glass path of the ui-sdk wrappers: the controls' socket. Off by default (null): every control
 * renders exactly as its theme draws it. A theme's part (a lazily loaded chunk, see
 * `theme/needs.ts`) may fill it with a glass kit: each wrapper then takes the kit's glass for its
 * kind, and its own plate, caps and press physics step aside through tokens (in the kit's own
 * stylesheet). Nothing of any kit is in this file: only the shapes a kit hands over. Screens reach
 * it through the ui-sdk controls and hooks (`useGlassOn`, `useSheetMotion`, `GlassStrip`, `CheckedField`).
 */
export interface GlassKit {
  /**
   * A body of glass (a toolbar, a strip of keys): its glass, rendered as the host's first child, and
   * its keys after it (`GlassPlaceContext` "body"). The popups those keys open grow out of the whole
   * body (`GlassBodyContext`), as the kit's menu swells out of a GlassButtonGroup.
   */
  Body: ComponentType<{ children?: ReactNode }>;
  /**
   * The glass of a button on its own, its first child: the kit's button glass, or, on the button
   * that opens a popup (inside `Popup`), that popup's share of the glass.
   */
  Button: ComponentType;
  /** The kit's sliding lens of a segmented control or a tab list, the container's first child. */
  Lens: ComponentType<{ value: string | number | null; disabled?: boolean; options?: string }>;
  /** The kit's canvas controls, with the app's accessible names and ids passed through. */
  Switch: ComponentType<GlassSwitchProps>;
  Checkbox: ComponentType<GlassCheckboxProps>;
  Slider: ComponentType<GlassSliderProps>;
  /**
   * The kit's frosted glass for what holds content, the first child of its host (`useFrost`):
   * `card`, GlassCard's glass (a panel, a sheet, a label, a pill); `field`, GlassInput's field
   * glass without its droplet (a text box, a number box).
   */
  Frost: ComponentType<{ kind: GlassFrostKind }>;
  /**
   * Around a text box whose value the app may refuse: the box shakes as it turns invalid, as the
   * kit's own does. The message is the app's to show.
   */
  CheckedField: ComponentType<{ invalid: boolean; children: ReactNode }>;
  /**
   * How a sheet of glass moves between its two ends (the Notebook's bottom sheet): the way the
   * kit's glass moves when it is pulled and let go.
   */
  sheet: GlassSheetMotion;
  /**
   * Makes one popup of the kit's glass (a menu, a select, a popover) for a popup whose button is a
   * glass of its own, and hands it up (`onPopup`; null once it is gone). Rendered beside the
   * popup's root by `PopupScope`, so the root itself never remounts when the theme changes.
   */
  PopupMaker: ComponentType<{ kind: GlassPopupKind; body?: boolean; onPopup: (popup: GlassPopupHandle | null) => void }>;
  /**
   * A popup's surface: hands its content the attributes it takes (`props`: the kit's popup surface,
   * or a card; `sideOffset`, the kit's own distance from the button it grows out of) and the glass
   * to render as its first child. `point`: the content is anchored to a point (no button of glass):
   * the surface grows out of that point (`at`, in the window) as the kit's menu grows out of its button.
   * `queue`: how its list's items take their places in the queue they arrive in, one after
   * another (see `GlassQueue`), where the kit's own popup of that kind queues them.
   */
  Surface: ComponentType<{
    kind: GlassPopupKind;
    point?: boolean;
    at?: { x: number; y: number };
    children: (surface: { props: GlassSurfaceProps; glass: ReactNode; queue?: GlassQueue }) => ReactNode;
  }>;
}

export type GlassFrostKind = "card" | "field";

export type GlassPopupKind = "menu" | "select" | "popover";

/**
 * The places of a popup list's items in the queue they arrive in (`--glass-i`), as the kit's own
 * popups give them: each child of the list its place, as GlassDropdownMenuContent does (what lies
 * inside a child shares its place), or each option its own, as GlassSelect does.
 */
export type GlassQueue = "children" | "options";

/** A popup made by the kit (opaque here). */
export type GlassPopupHandle = { readonly glassPopup: true };

/**
 * The popup a control lies in, while the glass is on: the kit's popup when its button is a glass
 * of its own (`popup`, with how many glass buttons have taken it, `anchors`), else null and the
 * popup is a card. See `PopupScope`.
 */
export interface GlassPopupScope {
  popup: GlassPopupHandle | null;
  anchors: number;
  setAnchors: (change: (n: number) => number) => void;
  /** The body of glass the popup grows out of, when its button is one of that body's keys. */
  body: GlassBodyHandle | null;
}

/**
 * A body of glass whose keys open popups (`GlassKit.Body`): each popup is registered with it, and
 * the one that opens claims the body's glass, which it then grows out of.
 */
export interface GlassBodyHandle {
  register: (popup: GlassPopupHandle) => () => void;
  claim: (popup: GlassPopupHandle) => void;
}

export const GlassBodyContext = createContext<GlassBodyHandle | null>(null);

export const GlassPopupScopeContext = createContext<GlassPopupScope | null>(null);

export interface GlassSurfaceProps {
  "data-glass-popup"?: "";
  "data-glass-skip"?: "";
  "data-glass-host"?: "";
  "data-glass-card"?: "";
  /** The surface lies edge on edge with its button, growing away from it: no gap, and the kit's stylesheet lays it there. */
  "data-glass-over"?: "edge";
  sideOffset?: number;
}

export interface GlassSwitchProps {
  checked: boolean;
  onChange: (checked: boolean, cause?: GlassChangeCause) => void;
  disabled?: boolean;
  name?: string;
  /** Props of the switch itself: its id and accessible name. */
  control?: Record<string, unknown>;
}

export interface GlassCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean, cause?: GlassChangeCause) => void;
  disabled?: boolean;
  name?: string;
  control?: Record<string, unknown>;
}

export interface GlassSliderProps {
  value: number;
  onChange: (value: number, cause?: GlassChangeCause) => void;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  name?: string;
  thumbLabel: string;
}

/**
 * What caused a glass control's change: UI SDK's own change details when its control made the
 * change, else the glass's gesture (`press`, `track-press`, `drag`) and its DOM event.
 */
export interface GlassChangeCause {
  reason: string;
  event?: Event;
}

export const GlassContext = createContext<GlassKit | null>(null);

/**
 * Where a control lies in glass: `body` inside a toolbar's body of glass (its keys are the body's,
 * its popups grow out of the body), `surface` inside a popup's glass (its buttons have no glass of their own,
 * as the kit's popover keeps its actions plain). Null: on the page.
 */
export const GlassPlaceContext = createContext<"body" | "surface" | null>(null);

/** A spring's place and speed (px, px/s). */
export type GlassSpring = { x: number; v: number };
export interface GlassSheetMotion {
  /** How far the sheet shows past an end it has been dragged or thrown `over` px beyond: a little, and never more. */
  stretch: (over: number) => number;
  /** Moves `spring` towards `target` by `dt` seconds on the glass's spring. False once it is at rest there. */
  settle: (spring: GlassSpring, target: number, dt: number) => boolean;
  /** Calls `step` on each of the glass's frames, before the glass draws, until it returns false. Returns a function that stops it. */
  drive: (step: (dt: number) => boolean) => () => void;
  /** After the sheet has been resized: every glass in it is drawn where it now is, on this same frame. */
  moved: (sheet: Element) => void;
}
