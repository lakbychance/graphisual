import { use, useEffect, useRef, useState } from "react";
import { Input, Popover, PopoverContent } from "@/components/ui-sdk";
import { GlassContext } from "@/components/ui-sdk/glass";

interface NodeLabelPopupProps {
  anchorPosition: { x: number; y: number };
  nodeId: number;
  currentLabel: string | undefined;
  /** Renames the node; a name another node already shows comes back refused, and the popup stays open. */
  onConfirm: (label: string) => string | null;
  onClose: () => void;
}

/** Rename a node: a single input anchored above it. Enter confirms, Escape cancels. No two nodes may show one name. */
export const NodeLabelPopup = ({ anchorPosition, nodeId, currentLabel, onConfirm, onClose }: NodeLabelPopupProps) => {
  // Content rendered already-open gets no initial focus from ui-sdk, so mount
  // closed and open on the next tick: it then focuses like a user-opened popup.
  const [isOpen, setIsOpen] = useState(false);
  useEffect(() => {
    setIsOpen(true);
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [taken, setTaken] = useState<string | null>(null);
  // In glass the field also shakes, as the kit's own does (`CheckedField`). The message is the same
  // note in the pop-up in every theme, there while the name is taken.
  const glass = use(GlassContext);

  const handleClose = () => setIsOpen(false);

  const handleConfirm = () => {
    const refused = onConfirm(inputRef.current?.value ?? "");
    if (refused === null) handleClose();
    else {
      setTaken(refused);
      // (Refused again with the name unchanged: the field shakes again.)
      if (glass && taken !== null) inputRef.current?.dispatchEvent(new Event("invalid"));
      inputRef.current?.select();
    }
  };

  const field = (
    <Input
      ref={inputRef}
      aria-label="Node label"
      defaultValue={currentLabel ?? ""}
      placeholder={String(nodeId)}
      maxLength={5}
      onFocus={(e) => e.currentTarget.select()}
      onChange={() => setTaken(null)}
      aria-invalid={taken !== null || undefined}
      aria-describedby={taken !== null ? "node-label-taken" : undefined}
      className="w-16 text-center text-sm font-bold"
    />
  );

  return (
    <Popover
      modal
      open={isOpen}
      onOpenChange={(open) => !open && handleClose()}
      onOpenChangeComplete={(open) => !open && onClose()}
    >
      <PopoverContent
        side="top"
        sideOffset={12}
        anchor={anchorPosition}
        className="p-2"
        aria-label="Rename node"
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.stopPropagation(); handleConfirm(); }
          if (e.key === "Escape") { e.stopPropagation(); handleClose(); }
        }}
      >
        {glass ? (
          <glass.CheckedField invalid={taken !== null}>{field}</glass.CheckedField>
        ) : (
          field
        )}
        {taken !== null && (
          <p id="node-label-taken" role="status" className="gs-description mt-1.5 text-center whitespace-nowrap">
            {taken} is already taken
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
};
