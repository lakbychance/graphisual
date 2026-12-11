/**
 * The kit's glass for each kind of control, as the ui-sdk wrappers take it (`GlassKit`, in
 * `components/ui-sdk/glass.ts`). Each part is the kit's own component, used as the kit's demo uses
 * it: the wrappers keep the app's behaviour, keyboard and accessible names, and put this glass in.
 */
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { GlassCardGlass } from "@/components/liquid-glass/glass-card";
import { GlassLayer } from "@/components/liquid-glass/glass-layer";
import { GlassLens } from "@/components/liquid-glass/glass-lens";
import {
  GlassPopupAnchor,
  GlassPopupSurface,
  SURFACE_CARD,
  useGlassPopup,
  type GlassPopup,
} from "@/components/liquid-glass/glass-popup";
import { Checkbox as KitCheckbox } from "@/components/liquid-glass/controls/Checkbox";
import { RangeSlider as KitSlider } from "@/components/liquid-glass/controls/RangeSlider";
import { Switch as KitSwitch } from "@/components/liquid-glass/controls/Switch";
import {
  GlassBodyContext,
  GlassPlaceContext,
  GlassPopupScopeContext,
  type GlassBodyHandle,
  type GlassCheckboxProps,
  type GlassKit,
  type GlassPopupHandle,
  type GlassPopupKind,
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
  children,
}: {
  kind: GlassPopupKind;
  point?: boolean;
  children: (surface: { props: GlassSurfaceProps; glass: ReactNode; queue?: GlassQueue }) => ReactNode;
}) {
  const scope = use(GlassPopupScopeContext);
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

function Lens({ value, disabled, options }: { value: string | number | null; disabled?: boolean; options?: string }) {
  return <GlassLens value={value} disabled={disabled} options={options} />;
}

/**
 * The kit's canvas controls in their dark palette (Liquid is a dark page), named around them
 * (`data-glass-palette`) rather than by a `data-theme` of their own, which would bring another
 * theme's tokens in. They have no label of their own: the app's labels name them.
 */
function Dark({ children }: { children: ReactNode }) {
  return (
    <span data-glass-palette="dark" style={{ display: "contents" }}>
      {children}
    </span>
  );
}

function SwitchGlass({ checked, onChange, disabled, name, control }: GlassSwitchProps) {
  return (
    <Dark>
      <KitSwitch checked={checked} onChange={onChange} disabled={disabled} name={name} controlProps={control} label="" size="sm" />
    </Dark>
  );
}

function CheckboxGlass({ checked, onChange, disabled, name, control }: GlassCheckboxProps) {
  return (
    <Dark>
      <KitCheckbox checked={checked} onChange={onChange} disabled={disabled} name={name} controlProps={control} label="" size="sm" />
    </Dark>
  );
}

function SliderGlass({ value, onChange, min, max, step, disabled, name, thumbLabel }: GlassSliderProps) {
  return (
    <Dark>
      <KitSlider
        value={value}
        onChange={onChange}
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

export const KIT: GlassKit = {
  Body,
  Button: ButtonGlass,
  Lens,
  Switch: SwitchGlass,
  Checkbox: CheckboxGlass,
  Slider: SliderGlass,
  PopupMaker,
  Surface,
};
