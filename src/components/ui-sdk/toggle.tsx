import {
  Toggle as UIToggle,
  ToggleGroup as UIToggleGroup,
  ToggleIcon as UIToggleIcon,
} from "@ui-sdk/react/toggle";
import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GlassContext } from "./glass";
import { ChoiceContext, useChoice } from "./glass-scope";

export interface ToggleGroupProps extends ComponentProps<typeof UIToggleGroup> {
  /** `well` sinks the group into the surface (the graphisual default); `flat` is borderless. */
  surface?: "well" | "flat";
  size?: "sm" | "md";
}

/** The options a lens travels between in a toggle group: its toggles (the pressed one is the choice). */
const TOGGLES = "[aria-pressed]";

/**
 * ToggleGroup — a sunken well holding raised toggles. Inside a Toolbar it
 * joins the toolbar's arrow-key navigation instead of adding a tab stop.
 *
 * In glass mode (`GlassContext`) a group with one choice (Auto / Step) is the kit's GlassTabs:
 * its toggles in the kit's look, the pressed one holding the flat highlight, and the kit's lens
 * sliding between them. The toggles stay toggles (pressed or not, to assistive tech and keys).
 */
export function ToggleGroup({ surface = "well", size = "sm", className, onValueChange, ...props }: ToggleGroupProps) {
  const glass = use(GlassContext);
  const [chosen, setChosen] = useChoice(props.value, props.defaultValue);
  if (!glass || props.multiple) {
    return (
      <UIToggleGroup
        data-surface={surface}
        data-size={size}
        className={cn("gs-toggle-group", className as string)}
        onValueChange={onValueChange}
        {...props}
      />
    );
  }
  const one = chosen?.[0] ?? null;
  return (
    <UIToggleGroup
      data-surface={surface}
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
      <glass.Lens value={one as string | null} disabled={!!props.disabled} options={TOGGLES} />
      <ChoiceContext value={{ value: one as string | null, chosen: (v) => v === one, size }}>{props.children as ReactNode}</ChoiceContext>
    </UIToggleGroup>
  );
}

export function Toggle({ className, children, ...props }: ComponentProps<typeof UIToggle>) {
  const glass = use(GlassContext);
  const choice = use(ChoiceContext);
  if (!glass || !choice) {
    return (
      <UIToggle className={cn("gs-toggle", className as string)} {...props}>
        {children}
      </UIToggle>
    );
  }
  const selected = choice.chosen(props.value);
  return (
    <UIToggle
      data-glass-option=""
      data-size={choice.size}
      data-selected={selected || undefined}
      className={className as string}
      {...props}
    >
      {selected && <span aria-hidden="true" data-glass-highlight="" />}
      <span data-glass-option-label="">{children as ReactNode}</span>
    </UIToggle>
  );
}

export function ToggleIcon({ className, ...props }: ComponentProps<typeof UIToggleIcon>) {
  return <UIToggleIcon className={cn("gs-toggle-icon", className as string)} {...props} />;
}
