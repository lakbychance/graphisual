import { useRef, useState } from "react";
import { Info, Workflow } from "lucide-react";
import {
  CardButton, Popover, PopoverContent, PopoverTrigger, Tabs, TabsList, TabsPanel, TabsTab,
  ToolbarButton, Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui-sdk";
import { algorithmRegistry, AlgorithmType } from "@/algorithms";

interface SelectedOption {
  key: string;
  text: string;
}

interface AlgorithmPickerProps {
  selectedAlgo: SelectedOption | undefined;
  onSelect: (key: string) => void;
  disabled?: boolean;
}

const CATEGORIES = [AlgorithmType.TRAVERSAL, AlgorithmType.PATHFINDING, AlgorithmType.TREE];

/** Algorithm picker: a toolbar button opening tabs of selectable cards. */
export const AlgorithmPicker = ({ selectedAlgo, onSelect, disabled }: AlgorithmPickerProps) => {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(AlgorithmType.TRAVERSAL);

  const selectedAlgorithm = selectedAlgo ? algorithmRegistry.get(selectedAlgo.key) : null;

  const cardsScrollRef = useRef<HTMLDivElement>(null);

  /** A new tab shows its cards from the top, even when the last tab was scrolled down (phone on its side). */
  const handleTabChange = (next: unknown) => {
    if (!next) return;
    if (cardsScrollRef.current) cardsScrollRef.current.scrollTop = 0;
    setActiveTab(next as AlgorithmType);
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
      setActiveTab(selectedAlgorithm?.metadata.type ?? AlgorithmType.TRAVERSAL);
      setOpenedSide(undefined);
    }
    setOpen(next);
  };

  const TriggerIcon = selectedAlgorithm?.metadata.icon ?? Workflow;

  const handleSelect = (algoId: string) => {
    onSelect(algoId);
    setOpen(false);
  };

  const cards = (category: AlgorithmType) =>
    algorithmRegistry.getByCategory(category).map(({ metadata }) => {
      const Icon = metadata.icon;
      return (
        <div key={metadata.id} className="relative flex">
          <CardButton
            className="w-full p-3"
            selected={selectedAlgo?.key === metadata.id}
            icon={<Icon className="h-6 w-6" />}
            title={metadata.name}
            subtitle={metadata.tagline}
            onClick={() => handleSelect(metadata.id)}
          />
          <Tooltip>
            <TooltipTrigger
              render={<a href={`/algorithm/${metadata.id}`} target="_blank" rel="noopener noreferrer" />}
              className="gs-button absolute top-1.5 right-1.5 z-10"
              data-variant="ghost"
              data-size="icon-xs"
              data-tone="muted"
              aria-label={`Learn more about ${metadata.name}`}
            >
              <Info aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="top">Learn more</TooltipContent>
          </Tooltip>
        </div>
      );
    });

  return (
    <Popover modal open={open} onOpenChange={handleOpenChange}>
      <ToolbarButton
        render={<PopoverTrigger />}
        variant="default"
        size="sm"
        disabled={disabled}
        aria-label="Select algorithm"
        className="w-auto md:min-w-[11rem]"
      >
        <TriggerIcon className="h-4 w-4 shrink-0" />
        <span className="hidden md:inline">{selectedAlgo ? selectedAlgo.text : "Algorithm"}</span>
      </ToolbarButton>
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
        <Tabs ref={watchOpenedSide} value={activeTab} onValueChange={handleTabChange} className="min-h-0 group-data-[side=top]/picker:flex-col-reverse">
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
            {CATEGORIES.map((category) => (
              <TabsPanel key={category} value={category} className="grid grid-cols-2 gap-3">
                {cards(category)}
              </TabsPanel>
            ))}
          </div>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
};
