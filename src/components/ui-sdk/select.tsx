import {
  Select as UISelect,
  SelectContent as UISelectContent,
  SelectItem as UISelectItem,
  SelectItemIcon as UISelectItemIcon,
  SelectItemIndicator as UISelectItemIndicator,
  SelectList as UISelectList,
  SelectTrigger as UISelectTrigger,
  SelectValue,
  SelectValueIcon,
} from "@ui-sdk/react/select";
import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CheckIcon } from "./check-icon";
import { GlassContext, GlassPlaceContext, type GlassQueue } from "./glass";
import { PopupScope, useGlassQueue } from "./glass-scope";
import { POPUP_CLEARANCE } from "./popup-clearance";

/** Select. In glass mode it is made of the kit's glass (`PopupScope`): GlassSelect out of a trigger on its own, else a card. */
export const Select = ((props: ComponentProps<typeof UISelect<unknown, false>>) => (
  <PopupScope kind="select">
    <UISelect {...props} />
  </PopupScope>
)) as typeof UISelect;
export { SelectValue, SelectValueIcon };

/** The select's button. In glass mode, on its own (not a toolbar's key), it is the kit's glass, the anchor its list swells out of. */
export function SelectTrigger({ className, children, ...props }: ComponentProps<typeof UISelectTrigger>) {
  const glass = use(GlassContext);
  const place = use(GlassPlaceContext);
  if (!glass || place) {
    return (
      <UISelectTrigger className={cn("gs-button gs-select-trigger", className as string)} {...props}>
        {children}
      </UISelectTrigger>
    );
  }
  return (
    <UISelectTrigger data-glass-host="" data-glass-button="" className={cn("gs-button gs-select-trigger", className as string)} {...props}>
      <glass.Button />
      {children as ReactNode}
    </UISelectTrigger>
  );
}

export function SelectContent({ className, sideOffset = 8, children, ...props }: ComponentProps<typeof UISelectContent>) {
  const glass = use(GlassContext);
  if (!glass) {
    return (
      <UISelectContent sideOffset={Number(sideOffset) + POPUP_CLEARANCE} className={cn("gs-menu gs-panel gs-select", className as string)} {...props}>
        {children}
      </UISelectContent>
    );
  }
  return (
    <glass.Surface kind="select">
      {({ props: { sideOffset: over, ...surface }, glass: layer, queue }) => (
        <UISelectContent
          sideOffset={over ?? Number(sideOffset) + POPUP_CLEARANCE}
          className={cn("gs-menu gs-panel gs-select", className as string)}
          {...surface}
          {...props}
        >
          {layer}
          {/* The list (the listbox, as in GlassSelect): what the kit fades as its glass comes and goes. */}
          <GlassPlaceContext value="surface">
            <GlassSelectList queue={queue}>{children as ReactNode}</GlassSelectList>
          </GlassPlaceContext>
        </UISelectContent>
      )}
    </glass.Surface>
  );
}

/** The select's list in glass, its options queued as GlassSelect queues them. */
function GlassSelectList({ queue, children }: { queue?: GlassQueue; children?: ReactNode }) {
  return (
    <UISelectList data-glass-list="" ref={useGlassQueue(queue)}>
      {children}
    </UISelectList>
  );
}

export function SelectItem({ className, ...props }: ComponentProps<typeof UISelectItem>) {
  return <UISelectItem className={cn("gs-menu-item gs-select-item", className as string)} {...props} />;
}

export function SelectItemIcon({ className, ...props }: ComponentProps<typeof UISelectItemIcon>) {
  return <UISelectItemIcon className={cn("gs-menu-icon", className as string)} {...props} />;
}

export function SelectItemIndicator({ className, children, ...props }: ComponentProps<typeof UISelectItemIndicator>) {
  return (
    <UISelectItemIndicator className={cn("gs-menu-indicator", className as string)} {...props}>
      {children ?? <CheckIcon />}
    </UISelectItemIndicator>
  );
}
