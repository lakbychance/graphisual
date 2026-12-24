import {
  Menu as UIMenu,
  MenuCheckboxItem as UIMenuCheckboxItem,
  MenuContent as UIMenuContent,
  MenuGroup,
  MenuGroupLabel as UIMenuGroupLabel,
  MenuItem as UIMenuItem,
  MenuItemIcon as UIMenuItemIcon,
  MenuItemIndicator as UIMenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem as UIMenuRadioItem,
  MenuSeparator as UIMenuSeparator,
  MenuShortcut as UIMenuShortcut,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CheckIcon } from "./check-icon";
import { GlassContext, GlassPlaceContext, type GlassQueue } from "./glass";
import { PopupScope, useGlassQueue } from "./glass-scope";
import { POPUP_CLEARANCE } from "./popup-clearance";

/** Menu. In glass mode it is made of the kit's glass (`PopupScope`): GlassMenu out of a button on its own, else a card. */
export function Menu(props: ComponentProps<typeof UIMenu>) {
  return (
    <PopupScope kind="menu">
      <UIMenu {...props} />
    </PopupScope>
  );
}
export { MenuTrigger, MenuGroup, MenuRadioGroup };

export function MenuContent({ className, sideOffset = 8, children, ...props }: ComponentProps<typeof UIMenuContent>) {
  const glass = use(GlassContext);
  if (!glass) {
    return (
      <UIMenuContent sideOffset={Number(sideOffset) + POPUP_CLEARANCE} className={cn("gs-menu gs-panel", className as string)} {...props}>
        {children}
      </UIMenuContent>
    );
  }
  return (
    <glass.Surface kind="menu">
      {({ props: { sideOffset: over, ...surface }, glass: layer, queue }) => (
        <UIMenuContent
          sideOffset={over ?? Number(sideOffset) + POPUP_CLEARANCE}
          className={cn("gs-menu gs-panel", className as string)}
          {...surface}
          {...props}
        >
          {layer}
          <GlassPlaceContext value="surface">
            <GlassMenuList queue={queue}>{children as ReactNode}</GlassMenuList>
          </GlassPlaceContext>
        </UIMenuContent>
      )}
    </glass.Surface>
  );
}

/** The menu's list in glass (what the kit fades as its glass comes and goes), its items queued as the kit queues them. */
function GlassMenuList({ queue, children }: { queue?: GlassQueue; children?: ReactNode }) {
  return (
    <div data-glass-list="" ref={useGlassQueue(queue)}>
      {children}
    </div>
  );
}

export function MenuItem({ className, ...props }: ComponentProps<typeof UIMenuItem>) {
  return <UIMenuItem className={cn("gs-menu-item", className as string)} {...props} />;
}

export function MenuRadioItem({ className, ...props }: ComponentProps<typeof UIMenuRadioItem>) {
  return <UIMenuRadioItem className={cn("gs-menu-item", className as string)} {...props} />;
}

/** A menu row that toggles a setting; shows the indicator while checked. */
export function MenuCheckboxItem({ className, ...props }: ComponentProps<typeof UIMenuCheckboxItem>) {
  return <UIMenuCheckboxItem className={cn("gs-menu-item", className as string)} {...props} />;
}

export function MenuItemIcon({ className, ...props }: ComponentProps<typeof UIMenuItemIcon>) {
  return <UIMenuItemIcon className={cn("gs-menu-icon", className as string)} {...props} />;
}

/** Check mark (or LED pip in some skins) for the chosen radio item. */
export function MenuItemIndicator({ className, children, ...props }: ComponentProps<typeof UIMenuItemIndicator>) {
  return (
    <UIMenuItemIndicator className={cn("gs-menu-indicator", className as string)} {...props}>
      {children ?? <CheckIcon />}
    </UIMenuItemIndicator>
  );
}

export function MenuGroupLabel({ className, ...props }: ComponentProps<typeof UIMenuGroupLabel>) {
  return <UIMenuGroupLabel className={cn("gs-menu-label", className as string)} {...props} />;
}

export function MenuSeparator({ className, ...props }: ComponentProps<typeof UIMenuSeparator>) {
  return <UIMenuSeparator className={cn("gs-menu-separator", className as string)} {...props} />;
}

export function MenuShortcut({ className, ...props }: ComponentProps<typeof UIMenuShortcut>) {
  return <UIMenuShortcut className={cn("gs-kbd gs-menu-shortcut", className as string)} {...props} />;
}
