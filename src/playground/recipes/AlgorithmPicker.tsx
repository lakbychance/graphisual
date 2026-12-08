import { useRef, useState } from "react";
import { Info, Workflow } from "lucide-react";
import {
  Button, CardButton, Popover, PopoverContent, PopoverTrigger, Tabs, TabsList, TabsPanel, TabsTab,
  ToolbarButton, Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui-sdk";
import { algorithmRegistry, AlgorithmType } from "@/algorithms";

const CATEGORIES = [AlgorithmType.TRAVERSAL, AlgorithmType.PATHFINDING, AlgorithmType.TREE];
const PANEL_CLASS = "grid grid-cols-2 content-start gap-3";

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

  /** The menu opens on the current algorithm's tab (Traversal when none is chosen). */
  const handleOpenChange = (next: boolean) => {
    if (next) setTab(selected?.metadata.type ?? AlgorithmType.TRAVERSAL);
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
      <PopoverContent side="bottom" align="center" sideOffset={12} className="flex w-[320px] flex-col" aria-label="Choose an algorithm">
        <Tabs value={tab} onValueChange={handleTabChange} className="min-h-0">
          {/* Narrow tab padding: three labels fit one row in the mono-caps themes too. */}
          <TabsList aria-label="Algorithm category" className="shrink-0 [&>.gs-tab]:px-1.5">
            <TabsTab value={AlgorithmType.TRAVERSAL}>Traversal</TabsTab>
            <TabsTab value={AlgorithmType.PATHFINDING}>Pathfinding</TabsTab>
            <TabsTab value={AlgorithmType.TREE}>Spanning tree</TabsTab>
          </TabsList>
          {/* One height on every tab, so the tab row never moves: the selected panel shares one grid
              cell with invisible, inert copies of the other tabs' cards, and the cell takes the
              tallest one's height. When the screen is too short for it (a phone on its side), the
              cards scroll inside the menu under the tab row; the negative margin and matching
              padding keep the cards' shadows inside the scroll area. */}
          <div ref={cardsScrollRef} className="-m-3 grid min-h-0 overflow-y-auto overscroll-contain p-3 [&>*]:[grid-area:1/1] [&>:not([data-selected])]:invisible">
            {CATEGORIES.map((cat) => (
              <TabsPanel key={cat} value={cat} className={PANEL_CLASS}>
                {cards(cat)}
              </TabsPanel>
            ))}
            {CATEGORIES.filter((cat) => cat !== tab).map((cat) => (
              <div key={`sizer-${cat}`} aria-hidden inert className={PANEL_CLASS}>
                {cards(cat)}
              </div>
            ))}
          </div>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
