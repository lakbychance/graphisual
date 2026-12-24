import { Checkbox as UICheckbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { use, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { CheckIcon } from "./check-icon";
import { GlassContext } from "./glass";
import { changeDetails, useChoice } from "./glass-scope";

/**
 * Checkbox — sunken square; the accent indicator pops in with a scale transition. In glass mode
 * (`GlassContext`) it is the kit's canvas checkbox; its id and accessible name are the app's.
 */
export function Checkbox({ className, ...props }: ComponentProps<typeof UICheckbox>) {
  const glass = use(GlassContext);
  const [on, setOn] = useChoice(props.checked, props.defaultChecked);
  if (!glass) {
    return (
      <UICheckbox className={cn("gs-checkbox", className as string)} {...props}>
        <CheckboxIndicator className="gs-checkbox-indicator" aria-hidden="true">
          <CheckIcon strokeWidth={2.25} />
        </CheckboxIndicator>
      </UICheckbox>
    );
  }
  const { checked: _checked, defaultChecked: _default, onCheckedChange, disabled, name, children: _children, style: _style, ...control } = props;
  return (
    <span data-glass-control="" className={cn("inline-flex", className as string)}>
      <glass.Checkbox
        checked={!!on}
        onChange={(next, cause) => {
          setOn(next);
          onCheckedChange?.(next, changeDetails(cause) as Parameters<NonNullable<typeof onCheckedChange>>[1]);
        }}
        disabled={disabled}
        name={name}
        control={control}
      />
    </span>
  );
}
