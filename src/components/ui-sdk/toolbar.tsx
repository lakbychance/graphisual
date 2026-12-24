import {
  Toolbar as UIToolbar,
  ToolbarButton as UIToolbarButton,
  ToolbarGroup as UIToolbarGroup,
  ToolbarSeparator as UIToolbarSeparator,
} from "@ui-sdk/react/toolbar";
import { use, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { buttonLook, type ButtonLook } from "./button";
import { GlassContext } from "./glass";

export interface ToolbarProps extends ComponentProps<typeof UIToolbar> {
  /** `panel` draws the raised surface + texture; `bare` is just the focus group. */
  surface?: "panel" | "bare";
}

/**
 * Toolbar — one tab stop, arrow keys move between items. In glass mode (`GlassContext`) it is one
 * body of the kit's glass: the glass layer comes first, and the body's tokens put its plate and
 * keys aside (`data-glass-body`). Its keys are the body's (no glass of their own), and the popups
 * they open grow out of the whole body (`GlassKit.Body`), as the kit's menu swells out of a
 * GlassButtonGroup; while one is open the body holds still, as the kit's does. A bare bar is a body too: it takes the plate
 * (the frosted look until the glass draws) and the plate's corners, over any corners of its own.
 */
export function Toolbar({ surface = "panel", className, children, ...props }: ToolbarProps) {
  const glass = use(GlassContext);
  if (!glass) {
    return (
      <UIToolbar
        data-surface={surface}
        className={cn("gs-toolbar", surface === "panel" && "gs-panel", className as string)}
        {...props}
      >
        {children}
      </UIToolbar>
    );
  }
  return (
    <UIToolbar
      data-surface={surface}
      data-glass-host=""
      data-glass-body=""
      className={cn("gs-toolbar gs-panel", className as string, "rounded-[var(--panel-radius)]")}
      {...props}
    >
      {typeof children === "function" ? (
        (state) => <glass.Body>{children(state)}</glass.Body>
      ) : (
        <glass.Body>{children}</glass.Body>
      )}
    </UIToolbar>
  );
}

/**
 * A strip of keys that is not a toolbar (no roving focus of its own): in glass mode one body of
 * glass, as a toolbar is (`data-glass-body`), its keys the body's and the popups they open growing
 * out of it (other props go on its element: a role, a name). Without the glass it is nothing: its
 * children stand as they are.
 */
export function GlassStrip({ className, children, ...props }: ComponentProps<"div">) {
  const glass = use(GlassContext);
  if (!glass) return children;
  return (
    <div {...props} data-glass-host="" data-glass-body="" className={cn("gs-toolbar gs-panel rounded-[var(--panel-radius)]", className)}>
      <glass.Body>{children}</glass.Body>
    </div>
  );
}

export type ToolbarButtonProps = ComponentProps<typeof UIToolbarButton> & ButtonLook;

/**
 * ToolbarButton — joins the toolbar's roving focus. Pass `render` to make it a
 * Menu/Select/Popover trigger at the same time (ui-sdk merges the props).
 */
export function ToolbarButton({
  variant = "ghost",
  size = "icon-sm",
  tone,
  className,
  ...props
}: ToolbarButtonProps) {
  return <UIToolbarButton {...buttonLook({ variant, size, tone }, className)} {...props} />;
}

export function ToolbarGroup({ className, ...props }: ComponentProps<typeof UIToolbarGroup>) {
  return <UIToolbarGroup className={cn("gs-toolbar-group", className as string)} {...props} />;
}

export function ToolbarSeparator({ className, ...props }: ComponentProps<typeof UIToolbarSeparator>) {
  return <UIToolbarSeparator className={cn("gs-toolbar-separator", className as string)} {...props} />;
}
