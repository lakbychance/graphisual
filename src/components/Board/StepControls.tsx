import { use, type ComponentProps, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui-sdk";
import { GlassContext } from "@/components/ui-sdk/glass";

interface StepControlsProps {
  stepIndex: number;
  totalSteps: number;
  isPlaying: boolean;
  canStepBackward: boolean;
  canStepForward: boolean;
  onJumpToStart: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onJumpToEnd: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  /** Without the panel around the keys, for a surface that already has one (the notebook's head). */
  bare?: boolean;
}

/** Icon key with a tooltip. Stays focusable while disabled so focus is not lost at either end of the run. */
function StepKey({ label, children, ...props }: { label: string; children: ReactNode } & ComponentProps<typeof Button>) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" focusableWhenDisabled aria-label={label} {...props} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Transport keys for step mode, in one toolbar-styled panel.
 *
 * Deliberately a plain group, not a roving-focus Toolbar: in step mode the
 * arrow keys, Home and End are the global transport shortcuts
 * (useGraphActions), so they must not also move focus between these keys.
 *
 * In glass mode (`GlassContext`) the group is one body of glass, as a toolbar is (bare or not).
 */
export const StepControls = ({
  stepIndex, totalSteps, isPlaying, canStepBackward, canStepForward,
  onJumpToStart, onStepBackward, onStepForward, onJumpToEnd, onTogglePlay, onStop, bare = false,
}: StepControlsProps) => {
  const glass = use(GlassContext);
  const keys = (
    <>
      <StepKey label="Jump to start" disabled={!canStepBackward} onClick={onJumpToStart}><SkipBack aria-hidden="true" /></StepKey>
      <StepKey label="Previous step" disabled={!canStepBackward} onClick={onStepBackward}><ChevronLeft aria-hidden="true" /></StepKey>
      <span className="gs-value text-xs md:text-sm px-2 min-w-12 whitespace-nowrap text-center" aria-live="polite">
        {stepIndex + 1} / {totalSteps}
      </span>
      <StepKey label="Next step" disabled={!canStepForward} onClick={onStepForward}><ChevronRight aria-hidden="true" /></StepKey>
      <StepKey label="Jump to end" disabled={!canStepForward} onClick={onJumpToEnd}><SkipForward aria-hidden="true" /></StepKey>
      <StepKey label={isPlaying ? "Pause" : "Play"} disabled={!canStepForward && !isPlaying} onClick={onTogglePlay}>
        {isPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </StepKey>
      <span role="separator" aria-orientation="vertical" className="gs-toolbar-separator" />
      <Tooltip>
        <TooltipTrigger render={<Button variant="ghost" size="sm" tone="danger" onClick={onStop} />}>Done</TooltipTrigger>
        <TooltipContent>End visualization</TooltipContent>
      </Tooltip>
    </>
  );
  if (glass) {
    return (
      <div
        role="group"
        aria-label="Step controls"
        data-surface={bare ? undefined : "panel"}
        data-glass-host=""
        data-glass-body=""
        className={`gs-toolbar gs-panel rounded-[var(--panel-radius)] ${bare ? "gap-1" : "justify-around gap-1 md:gap-2"}`}
      >
        <glass.Body>{keys}</glass.Body>
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-label="Step controls"
      data-surface={bare ? undefined : "panel"}
      className={bare ? "gs-toolbar gap-1" : "gs-toolbar gs-panel justify-around gap-1 md:gap-2"}
    >
      {keys}
    </div>
  );
};
