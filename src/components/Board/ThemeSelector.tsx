import { Check, Settings, Volume2, VolumeX } from "lucide-react";
import {
  Button, Menu, MenuCheckboxItem, MenuContent, MenuGroup, MenuGroupLabel, MenuItemIcon, MenuItemIndicator, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger, Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui-sdk";
import type { Theme } from "@/theme";
import { useSettingsStore } from "../../store/settingsStore";
import { useSyncExternalStore } from "react";
import { offeredThemes, watchSupport } from "@/theme/needs";

interface ThemeSelectorProps {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  alignDropdown: "start" | "end";
}

/** Settings menu: theme (a radio group, so the active theme is announced as checked) and sound. */
export const ThemeSelector = ({ theme, setTheme, alignDropdown }: ThemeSelectorProps) => {
  const soundEnabled = useSettingsStore((state) => state.soundEnabled);
  const setSoundEnabled = useSettingsStore((state) => state.setSoundEnabled);
  // The theme list, as far as this build has it and this device can show it (`theme/needs.ts`): a
  // theme with a device check is added once this visit knows it can be shown, never taken back.
  const options = useSyncExternalStore(watchSupport, () => offeredThemes(theme), () => offeredThemes(theme));
  return (
    <Menu>
      <Tooltip>
        <TooltipTrigger render={<Button render={<MenuTrigger />} variant="ghost" size="icon-sm" aria-label="Settings" />}>
          <Settings size={18} className="text-(--color-text-muted)" />
        </TooltipTrigger>
        <TooltipContent side="top">Settings</TooltipContent>
      </Tooltip>
      <MenuContent align={alignDropdown} sideOffset={8} className="w-44">
        <MenuGroup>
          <MenuGroupLabel>Theme</MenuGroupLabel>
          <MenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
            {options.map((option) => (
              <MenuRadioItem key={option.value} value={option.value} closeOnSelect>
                <MenuItemIcon>{option.icon && <option.icon aria-hidden="true" />}</MenuItemIcon>
                {option.label}
                <MenuItemIndicator><Check className="h-3.5 w-3.5" aria-hidden="true" /></MenuItemIndicator>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuCheckboxItem value="sound" checked={soundEnabled} onCheckedChange={setSoundEnabled}>
          <MenuItemIcon>{soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</MenuItemIcon>
          Sound
          <MenuItemIndicator><Check className="h-3.5 w-3.5" aria-hidden="true" /></MenuItemIndicator>
        </MenuCheckboxItem>
      </MenuContent>
    </Menu>
  );
};
