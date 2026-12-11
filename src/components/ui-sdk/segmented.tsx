import {
  SegmentedControl as UISegmentedControl,
  SegmentedControlIndicator as UISegmentedControlIndicator,
  SegmentedControlItem as UISegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GlassContext } from "./glass";
import { ChoiceContext, useChoice } from "./glass-scope";

export interface SegmentedControlProps extends Omit<ComponentProps<typeof UISegmentedControl>, "children"> {
  size?: "sm" | "md";
  children?: ReactNode;
}

/**
 * SegmentedControl — radio semantics with a sliding raised indicator.
 * The indicator part measures the checked item and exposes
 * `--segmented-control-indicator-*` variables; `ui-sdk.css` turns those into
 * the moving "key cap".
 *
 * In glass mode (`GlassContext`) it is the kit's GlassTabs: its options in the kit's look, the
 * chosen one holding the flat highlight, and the kit's lens sliding between them.
 */
export function SegmentedControl({ size = "sm", className, children, onValueChange, ...props }: SegmentedControlProps) {
  const glass = use(GlassContext);
  const [chosen, setChosen] = useChoice(props.value, props.defaultValue);
  if (!glass) {
    return (
      <UISegmentedControl
        data-size={size}
        className={cn("gs-segmented", className as string)}
        onValueChange={onValueChange}
        {...props}
      >
        <UISegmentedControlIndicator className="gs-segmented-indicator" />
        {children}
      </UISegmentedControl>
    );
  }
  return (
    <UISegmentedControl
      data-size={size}
      data-glass-host=""
      data-glass-lens-group=""
      className={className as string}
      onValueChange={(next, details) => {
        setChosen(next);
        onValueChange?.(next, details);
      }}
      {...props}
    >
      <glass.Lens value={(chosen ?? null) as string | null} disabled={!!props.disabled} />
      <ChoiceContext value={{ value: (chosen ?? null) as string | number | null, chosen: (v) => v === chosen, size }}>{children}</ChoiceContext>
    </UISegmentedControl>
  );
}

export function SegmentedControlItem({ className, children, ...props }: ComponentProps<typeof UISegmentedControlItem>) {
  const glass = use(GlassContext);
  const choice = use(ChoiceContext);
  if (!glass || !choice) {
    return (
      <UISegmentedControlItem className={cn("gs-segmented-item", className as string)} {...props}>
        {children}
      </UISegmentedControlItem>
    );
  }
  const selected = choice.chosen(props.value);
  return (
    <UISegmentedControlItem
      data-glass-option=""
      data-size={choice.size}
      data-selected={selected || undefined}
      className={className as string}
      {...props}
    >
      {selected && <span aria-hidden="true" data-glass-highlight="" />}
      <span data-glass-option-label="">{children as ReactNode}</span>
    </UISegmentedControlItem>
  );
}
