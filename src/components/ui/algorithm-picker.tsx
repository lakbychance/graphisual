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
const PANEL_CLASS = "grid grid-cols-2 content-start gap-3";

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

  /** The menu opens on the current algorithm's tab (Traversal when none is chosen). */
  const handleOpenChange = (next: boolean) => {
    if (next) setActiveTab(selectedAlgorithm?.metadata.type ?? AlgorithmType.TRAVERSAL);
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
      <PopoverContent align="center" sideOffset={12} className="flex w-[320px] flex-col" aria-label="Choose an algorithm">
        <Tabs value={activeTab} onValueChange={handleTabChange} className="min-h-0">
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
            {CATEGORIES.map((category) => (
              <TabsPanel key={category} value={category} className={PANEL_CLASS}>
                {cards(category)}
              </TabsPanel>
            ))}
            {CATEGORIES.filter((category) => category !== activeTab).map((category) => (
              <div key={`sizer-${category}`} aria-hidden inert className={PANEL_CLASS}>
                {cards(category)}
              </div>
            ))}
          </div>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
};
