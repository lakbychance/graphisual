import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Divider, Popover, PopoverContent, PopoverTrigger, Tabs, TabsList, TabsPanel, TabsTab, ToolbarButton } from "@/components/ui-sdk";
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
      {/* Never taller than the screen shows (a phone on its side): the tabs stay, and what is under them
          scrolls, all but the Custom tab's Generate graph button, which stays along the bottom (D105). */}
      <PopoverContent
        className="w-[300px] p-0 flex flex-col max-h-[min(var(--available-height),calc(100dvh_-_1rem))]"
        align="center"
        sideOffset={12}
        aria-label="Generate a graph"
      >
        <Tabs defaultValue="templates" className="gap-0 min-h-0">
          <div className="p-2">
            <TabsList aria-label="Generator mode">
              <TabsTab value="templates">Templates</TabsTab>
              <TabsTab value="custom">Custom</TabsTab>
            </TabsList>
          </div>
          <Divider orientation="horizontal" />
          <TabsPanel value="templates" className="p-3 min-h-0 overflow-y-auto overscroll-contain scroll-py-3">
            <TemplatesTab onGenerate={handleGenerate} />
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
