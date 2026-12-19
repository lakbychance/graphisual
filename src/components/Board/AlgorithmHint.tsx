import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { cn } from "@/lib/utils";
import { useFrost } from "@/components/ui-sdk";

interface AlgorithmHintProps {
  text: string;
  algorithmName: string,
}

export const AlgorithmHint = ({ text, algorithmName }: AlgorithmHintProps) => {
  const prefersReducedMotion = useReducedMotion();
  // Once it is leaving (its exit still playing), the fits no longer keep clear of it.
  const present = useIsPresent();
  // In glass the pill is the kit's frosted card glass at rest, with no ring (the owner's decision,
  // 2026-12-18: iOS look); its words stay as they are.
  const [frost, frostGlass] = useFrost();

  return (
    <m.div
      layout
      // Tidy's fit keeps the graph clear of it (see `fitTidied`), as a generated graph's does on a phone
      // on its side (`fitNewGraph`, D106). Centred by its margins, not a shift, so where it is measured
      // (its offset) is where it shows.
      data-algorithm-hint={present ? "" : undefined}
      className={cn(
        "fixed z-40 inset-x-0 mx-auto w-fit max-w-[calc(100vw-2rem)]",
        // Mobile: center top
        "top-4",
        // Desktop: below toolbar
        "md:top-[5.5rem]",
      )}
    >
      <m.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: -8, filter: "blur(4px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        exit={prefersReducedMotion ? undefined : { opacity: 0, y: -8, filter: "blur(4px)" }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="relative rounded-md"
        {...frost}>
        {/* (On its way out the pill keeps its frosted look without the glass: glass that moves is drawn again on every frame, here while the step keys come in over it.) */}
        {present ? frostGlass : null}
        {/* Content layer - persists for width animation */}
        <m.div
          transition={{ duration: prefersReducedMotion ? 0 : 0.6, type: 'spring', bounce: 0.4 }}
          className={cn("relative rounded-[inherit] text-sm text-center text-(--color-text) overflow-hidden flex justify-center", !frostGlass && "bg-(--color-surface)")}
        >
          <AnimatePresence mode='popLayout' initial={false}>
            <m.span
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.95, filter: 'blur(1px)', x: '100%' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', x: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.95, filter: 'blur(1px)', x: '-100%' }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.6, type: 'spring', bounce: 0.2 }}
              key={text}
              className="font-medium z-10 px-4 py-2.5 w-fit whitespace-nowrap"
            >
              {text}
            </m.span>
          </AnimatePresence>
        </m.div>

        {/* Border layer - remounts on algorithm change for pulse (none in glass) */}
        <AnimatePresence>
          {!frostGlass && <m.div
            key={algorithmName}
            initial={{ boxShadow: "inset 0 0 0 2px var(--color-accent-form)" }}
            animate={{
              boxShadow: prefersReducedMotion
                ? "inset 0 0 0 2px var(--color-accent-form)"
                : ["inset 0 0 0 2px var(--color-accent-form)", "inset 0 0 0 12px var(--color-accent-form)", "inset 0 0 0 2px var(--color-accent-form)"],
            }}
            transition={{
              boxShadow: {
                duration: prefersReducedMotion ? 0 : 0.6,
                repeat: 1,
                repeatType: 'mirror',
                type: "spring",
                bounce: 0.2,
              },
            }}
            className="absolute inset-0 rounded-[inherit] pointer-events-none"
          />}
        </AnimatePresence>
      </m.div>
    </m.div>
  );
};
