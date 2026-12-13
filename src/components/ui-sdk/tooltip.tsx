import {
  Tooltip as UITooltip,
  TooltipArrow,
  TooltipContent as UITooltipContent,
  TooltipTrigger,
} from "@ui-sdk/react/tooltip";
import { createContext, use, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TIMING } from "@/constants/ui";
import { useFrost } from "./surface";

/** Tooltip root with the app-wide hover delay (ui-sdk opens later ones instantly while one is showing). */
export function Tooltip({ delay = TIMING.TOOLTIP_DELAY, onOpenChange, onOpenChangeComplete, ...props }: ComponentProps<typeof UITooltip>) {
  // Whether the label is on screen, its way out included: its glass is there only then (a page
  // holds dozens of labels that wait hidden, and a glass for each would be one more for the
  // glass's engine to look at on every frame of anything else).
  const [shown, setShown] = useState(false);
  return (
    <TooltipShown value={shown || props.open === true}>
      <UITooltip
        delay={delay}
        onOpenChange={(open, ...rest) => {
          if (open) setShown(true);
          onOpenChange?.(open, ...rest);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) setShown(false);
          onOpenChangeComplete?.(open);
        }}
        {...props}
      />
    </TooltipShown>
  );
}
const TooltipShown = createContext(false);
export { TooltipTrigger };

export interface TooltipContentProps extends Omit<ComponentProps<typeof UITooltipContent>, "children"> {
  arrow?: boolean;
  children?: ReactNode;
}

/**
 * TooltipContent — inverted chip that scales from `--transform-origin`. In glass mode it is a small
 * label of the kit's frosted card glass, still under the pointer, with no arrow (glass has none).
 */
export function TooltipContent({ arrow = true, className, children, sideOffset = 12, ...props }: TooltipContentProps) {
  const [host, frosted] = useFrost();
  const shown = use(TooltipShown);
  const frost = shown ? host : {};
  const glass = shown ? frosted : null;
  return (
    <UITooltipContent sideOffset={sideOffset} className={cn("gs-tooltip", className as string)} {...frost} {...props}>
      {glass}
      {children}
      {arrow && !frosted && <TooltipArrow className="gs-tooltip-arrow" />}
    </UITooltipContent>
  );
}
