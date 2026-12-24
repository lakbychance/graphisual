import {
  Tabs as UITabs,
  TabsIndicator as UITabsIndicator,
  TabsList as UITabsList,
  TabsPanel as UITabsPanel,
  TabsTab as UITabsTab,
} from "@ui-sdk/react/tabs";
import { use, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GlassContext } from "./glass";
import { ChoiceContext, useChoice } from "./glass-scope";

/**
 * Tabs. In glass mode (`GlassContext`) its tab list is the kit's GlassTabs: the tabs in the kit's
 * look, the chosen one holding the flat highlight, and the kit's lens sliding between them.
 */
export function Tabs({ className, onValueChange, ...props }: ComponentProps<typeof UITabs>) {
  const glass = use(GlassContext);
  const [chosen, setChosen] = useChoice(props.value, props.defaultValue);
  if (!glass) return <UITabs className={cn("gs-tabs", className as string)} onValueChange={onValueChange} {...props} />;
  return (
    <ChoiceContext value={{ value: (chosen ?? null) as string | number | null, chosen: (v) => v === chosen, size: "md" }}>
      <UITabs
        className={cn("gs-tabs", className as string)}
        onValueChange={(next, details) => {
          setChosen(next);
          onValueChange?.(next, details);
        }}
        {...props}
      />
    </ChoiceContext>
  );
}

/** TabsList — sunken rail; the indicator is the raised cap that slides to the selected tab. */
type TabsListProps = Omit<ComponentProps<typeof UITabsList>, "children"> & { children?: ReactNode };

export function TabsList({ className, children, ...props }: TabsListProps) {
  const glass = use(GlassContext);
  const choice = use(ChoiceContext);
  if (!glass || !choice) {
    return (
      <UITabsList className={cn("gs-tabs-list", className as string)} {...props}>
        <UITabsIndicator className="gs-tabs-indicator" />
        {children}
      </UITabsList>
    );
  }
  return (
    <UITabsList data-glass-host="" data-glass-lens-group="" data-size={choice.size} className={className as string} {...props}>
      <ChosenLens />
      {children}
    </UITabsList>
  );
}

/** The lens over the chosen tab (the tab whose option holds the highlight). */
function ChosenLens() {
  const glass = use(GlassContext);
  const choice = use(ChoiceContext);
  if (!glass || !choice) return null;
  return <glass.Lens value={choice.value ?? null} />;
}

export function TabsTab({ className, children, ...props }: ComponentProps<typeof UITabsTab>) {
  const glass = use(GlassContext);
  const choice = use(ChoiceContext);
  if (!glass || !choice) {
    return (
      <UITabsTab className={cn("gs-tab", className as string)} {...props}>
        {children}
      </UITabsTab>
    );
  }
  const selected = choice.chosen(props.value);
  return (
    <UITabsTab
      data-glass-option=""
      data-size={choice.size}
      data-selected={selected || undefined}
      className={className as string}
      {...props}
    >
      {selected && <span aria-hidden="true" data-glass-highlight="" />}
      <span data-glass-option-label="">{children as ReactNode}</span>
    </UITabsTab>
  );
}

export function TabsPanel({ className, ...props }: ComponentProps<typeof UITabsPanel>) {
  return <UITabsPanel className={cn("gs-tabs-panel", className as string)} {...props} />;
}
