import { useRef, useState } from "react";
import { Info, Workflow } from "lucide-react";
import {
  Button, CardButton, Popover, PopoverContent, PopoverTrigger, Tabs, TabsList, TabsPanel, TabsTab,
  ToolbarButton, Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui-sdk";
import { algorithmRegistry, AlgorithmType } from "@/algorithms";

const CATEGORIES = [AlgorithmType.TRAVERSAL, AlgorithmType.PATHFINDING, AlgorithmType.TREE];

interface AlgorithmPickerProps {
  value: string | null;
  onChange: (id: string) => void;
  disabled?: boolean;
  /** Render as a toolbar item (joins arrow-key navigation) or a standalone button. */
  inToolbar?: boolean;
}

/**
 * Algorithm picker: a popover holding tabs of selectable cards.
 * ui-sdk: Popover (modal, returns focus to the trigger), Tabs with a sliding
 * indicator, Tooltip on the info links.
 */
export function AlgorithmPicker({ value, onChange, disabled, inToolbar = true }: AlgorithmPickerProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(AlgorithmType.TRAVERSAL);
  const selected = value ? algorithmRegistry.get(value) : undefined;

  const cardsScrollRef = useRef<HTMLDivElement>(null);

  /** A new tab shows its cards from the top, even when the last tab was scrolled down (phone on its side). */
  const handleTabChange = (next: unknown) => {
    if (!next) return;
    if (cardsScrollRef.current) cardsScrollRef.current.scrollTop = 0;
    setTab(next as AlgorithmType);
  };

  /**
   * The side of its button the menu opened on (above on phones, below on desktop). It keeps that side
   * while open, so a taller or shorter tab never flips it over and the tab row stays put.
   */
  const [openedSide, setOpenedSide] = useState<"top" | "bottom">();
  const watchOpenedSide = (el: HTMLElement | null) => {
    const popup = el?.closest<HTMLElement>(".gs-popover");
    if (!popup) return;
    const lock = () => {
      const side = popup.dataset.side;
      if (side === "top" || side === "bottom") setOpenedSide((locked) => locked ?? side);
    };
    lock();
    const observer = new MutationObserver(lock);
    observer.observe(popup, { attributeFilter: ["data-side"] });
    return () => observer.disconnect();
  };

  /** The menu opens on the current algorithm's tab (Traversal when none is chosen). */
  const handleOpenChange = (next: boolean) => {
    if (next) {
      setTab(selected?.metadata.type ?? AlgorithmType.TRAVERSAL);
      setOpenedSide(undefined);
    }
    setOpen(next);
  };

  const TriggerIcon = selected?.metadata.icon ?? Workflow;

  const trigger = inToolbar ? (
    <ToolbarButton render={<PopoverTrigger />} variant="default" size="sm" disabled={disabled} className="md:min-w-[11rem]">
      <TriggerIcon className="h-4 w-4" />
      <span>{selected ? selected.metadata.name : "Algorithm"}</span>
    </ToolbarButton>
  ) : (
    <Button render={<PopoverTrigger />} size="sm" disabled={disabled}>
      <TriggerIcon className="h-4 w-4" />
      <span>{selected ? selected.metadata.name : "Algorithm"}</span>
    </Button>
  );

  const cards = (cat: AlgorithmType) =>
    algorithmRegistry.getByCategory(cat).map((algo) => {
      const Icon = algo.metadata.icon;
      return (
        <div key={algo.metadata.id} className="relative flex">
          <CardButton
            className="w-full p-3"
            selected={value === algo.metadata.id}
            icon={<Icon className="h-6 w-6" />}
            title={algo.metadata.name}
            subtitle={algo.metadata.tagline}
            onClick={() => { onChange(algo.metadata.id); setOpen(false); }}
          />
          <Tooltip>
            <TooltipTrigger
              render={<a href={`/algorithm/${algo.metadata.id}`} target="_blank" rel="noopener noreferrer" />}
              className="gs-button absolute top-1.5 right-1.5 z-10"
              data-variant="ghost"
              data-size="icon-xs"
              data-tone="muted"
            >
              <Info aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="top">Learn more</TooltipContent>
          </Tooltip>
        </div>
      );
    });

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal>
      {trigger}
      <PopoverContent
        side={openedSide ?? "bottom"}
        align="center"
        sideOffset={12}
        className="group/picker flex max-h-[calc(var(--available-height)-1px)] w-[320px] flex-col"
        aria-label="Choose an algorithm"
      >
        {/* The tab row sits on the side nearest the menu button: at the bottom when the menu opens
            upward (phones), at the top when it opens downward. That edge stays put, so the tab row
            never moves when a tab changes the menu's height. Only the look flips: the tabs still come
            before the cards for the keyboard and screen readers. A pixel short of the room on its side,
            so rounding never tips a tall tab over to the other side. */}
        <Tabs ref={watchOpenedSide} value={tab} onValueChange={handleTabChange} className="min-h-0 group-data-[side=top]/picker:flex-col-reverse">
          {/* Narrow tab padding: three labels fit one row in the mono-caps themes too. */}
          <TabsList aria-label="Algorithm category" className="shrink-0 [&>.gs-tab]:px-1.5">
            <TabsTab value={AlgorithmType.TRAVERSAL}>Traversal</TabsTab>
            <TabsTab value={AlgorithmType.PATHFINDING}>Pathfinding</TabsTab>
            <TabsTab value={AlgorithmType.TREE}>Spanning tree</TabsTab>
          </TabsList>
          {/* The menu fits the selected tab's cards. On short screens (a phone on its side) they scroll
              inside the menu; the negative margin and matching padding keep the cards' shadows inside the
              scroll area. */}
          <div ref={cardsScrollRef} className="-m-3 min-h-0 overflow-y-auto overscroll-contain p-3">
            {CATEGORIES.map((cat) => (
              <TabsPanel key={cat} value={cat} className="grid grid-cols-2 gap-3">
                {cards(cat)}
              </TabsPanel>
            ))}
          </div>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
