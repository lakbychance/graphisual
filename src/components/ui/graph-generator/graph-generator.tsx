import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Divider, Popover, PopoverContent, PopoverTrigger, Tabs, TabsList, TabsPanel, TabsTab, ToolbarButton, glassRow, useOpenedSide,
} from "@/components/ui-sdk";
import { useGraphStore } from "../../../store/graphStore";
import { fitNewGraph } from "../../../hooks/useRunFit";
import { type GeneratedGraph } from "../../../utils/graph/graphGenerator";
import { TemplatesTab } from "./templates-tab";
import { CustomGeneratorForm } from "./custom-generator-form";

interface GraphGeneratorProps {
  disabled?: boolean;
}

/** Graph generator: popover with template tiles and a custom form. */
export const GraphGenerator = ({ disabled }: GraphGeneratorProps) => {
  const [open, setOpen] = useState(false);
  const setGraph = useGraphStore((state) => state.setGraph);
  /** The side of its button the menu opened on (above on phones, below on desktop), kept while open. */
  const [openedSide, watchOpenedSide] = useOpenedSide(open);
  /** In glass, the rows come in top first: the tab row first when it is at the top, last when the menu opens upward. */
  const tabsRow = openedSide === "top" ? 1 : 0;

  const handleGenerate = (result: GeneratedGraph) => {
    setGraph(result.nodes, result.edges, result.nodeCounter);
    // The learner sees the whole new graph, whatever the screen.
    fitNewGraph();
    setOpen(false);
  };

  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <ToolbarButton
        render={<PopoverTrigger />}
        variant="default"
        size="sm"
        disabled={disabled}
        aria-label="Generate graph"
        className="w-auto md:w-[110px]"
      >
        <Sparkles className="h-4 w-4 shrink-0" />
        <span className="hidden md:inline">Generate</span>
      </ToolbarButton>
      {/* Never taller than the screen shows (a phone on its side): the tabs stay, and the rest scrolls, all
          but the Custom tab's Generate graph button, which stays next to the scrolling options (D105). A
          pixel short of the room on its side, so rounding never tips a tall tab over to the other side. */}
      <PopoverContent
        side={openedSide}
        className="group/generator w-[300px] p-0 flex flex-col max-h-[min(calc(var(--available-height)-1px),calc(100dvh_-_1rem))]"
        align="center"
        sideOffset={12}
        aria-label="Generate a graph"
      >
        {/* The menu fits each tab. Its tab row, and the divider between it and the
            contents, sit on the side nearest the
            Generate button: at the bottom when the menu opens upward (phones), at the top when it opens
            downward. That edge stays put, so the tab row never moves when a tab or a Custom option
            changes the menu's height. Only the look flips: the tabs still come first for the keyboard
            and screen readers. */}
        <Tabs ref={watchOpenedSide} defaultValue="templates" className="gap-0 min-h-0 group-data-[side=top]/generator:flex-col-reverse">
          <div className="p-2" {...glassRow(tabsRow)}>
            <TabsList aria-label="Generator mode" data-glass-even="">
              <TabsTab value="templates">Templates</TabsTab>
              <TabsTab value="custom">Custom</TabsTab>
            </TabsList>
          </div>
          <Divider orientation="horizontal" {...glassRow(tabsRow)} />
          <TabsPanel value="templates" className="p-3 min-h-0 overflow-y-auto overscroll-contain scroll-py-3">
            <TemplatesTab onGenerate={handleGenerate} glassPlace={1 - tabsRow} />
          </TabsPanel>
          {/* A column only while chosen: leaving, it takes no room (see `.gs-tabs-panel` in ui-sdk.css). */}
          <TabsPanel value="custom" className="min-h-0 data-[selected]:flex data-[selected]:flex-col">
            <CustomGeneratorForm onGenerate={handleGenerate} />
          </TabsPanel>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
};
