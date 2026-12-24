import { Switch as UISwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { use, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { GlassContext } from "./glass";
import { changeDetails, useChoice } from "./glass-scope";

/**
 * Switch — a physical rocker: sunken track, raised thumb that slides. In glass mode
 * (`GlassContext`) it is the kit's canvas switch; its id and accessible name are the app's.
 */
export function Switch({ className, ...props }: ComponentProps<typeof UISwitch>) {
  const glass = use(GlassContext);
  const [on, setOn] = useChoice(props.checked, props.defaultChecked);
  if (!glass) {
    return (
      <UISwitch className={cn("gs-switch", className as string)} {...props}>
        <SwitchThumb className="gs-switch-thumb" />
      </UISwitch>
    );
  }
  const { checked: _checked, defaultChecked: _default, onCheckedChange, disabled, name, children: _children, style: _style, ...control } = props;
  return (
    <span data-glass-control="" className={cn("inline-flex", className as string)}>
      <glass.Switch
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
