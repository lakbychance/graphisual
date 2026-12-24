import {
  Slider as UISlider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import { use, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { GlassContext } from "./glass";
import { changeDetails } from "./glass-scope";

export interface SliderProps extends ComponentProps<typeof UISlider> {
  /** `accent` colours the thumb with the form accent; `default` keeps it a plain puck. */
  variant?: "default" | "accent";
  /** Draw tick marks under the track, one per `step` (capped at 24). */
  ticks?: boolean;
  /** Show the formatted value beside the track. */
  showValue?: boolean;
  thumbLabel: string;
}

/**
 * Slider — etched groove, filled indicator, grip-lined thumb.
 * ui-sdk renders a real `<input type="range">` inside the thumb, so focus
 * styling uses `:has(:focus-visible)` and phones adjust it with screen-reader
 * gestures.
 *
 * In glass mode (`GlassContext`) it is the kit's canvas slider (RangeSlider), its thumb named by
 * `thumbLabel`. The kit's slider has no tick marks: ours are drawn beneath it, outside its glass.
 */
export function Slider({
  variant = "default",
  ticks = false,
  showValue = false,
  thumbLabel,
  className,
  min = 0,
  max = 100,
  step = 1,
  ...props
}: SliderProps) {
  const glass = use(GlassContext);
  const tickCount = ticks ? Math.min(24, Math.round((max - min) / step)) : 0;
  // Majors land on a regular interval that divides the scale evenly, so the last gap is never short.
  const majorEvery = [5, 4, 3, 2].find((n) => tickCount % n === 0) ?? tickCount;
  const tickMarks = tickCount > 0 && (
    <span className="gs-slider-ticks" aria-hidden="true">
      {Array.from({ length: tickCount + 1 }, (_, i) => (
        <span key={i} data-major={i % majorEvery === 0 || undefined} />
      ))}
    </span>
  );
  if (glass) {
    const { value, defaultValue, onValueChange, disabled, name } = props;
    const single = (v: unknown) => (Array.isArray(v) ? (v[0] as number) : (v as number | undefined));
    return (
      <div data-glass-control="" data-variant={variant} className={cn("relative flex w-full items-center gap-2", className as string)}>
        <span className="relative flex-1">
          <glass.Slider
            value={single(value) ?? single(defaultValue) ?? min}
            onChange={(next, cause) =>
              onValueChange?.(next, changeDetails(cause, { thumb: 0 }) as Parameters<NonNullable<typeof onValueChange>>[1])
            }
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            name={name}
            thumbLabel={thumbLabel}
          />
          {tickMarks}
        </span>
        {showValue && <span className="gs-slider-value">{single(value)}</span>}
      </div>
    );
  }
  return (
    <UISlider
      data-variant={variant}
      className={cn("gs-slider", className as string)}
      min={min}
      max={max}
      step={step}
      {...props}
    >
      <SliderControl className="gs-slider-control">
        <SliderTrack className="gs-slider-track">
          <SliderIndicator className="gs-slider-indicator" />
          <SliderThumb className="gs-slider-thumb" aria-label={thumbLabel}>
            <span className="gs-slider-grip" aria-hidden="true" />
          </SliderThumb>
        </SliderTrack>
        {tickMarks}
      </SliderControl>
      {showValue && <SliderValue className="gs-slider-value" />}
    </UISlider>
  );
}
