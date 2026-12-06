/**
 * A step in parts (the engine's `narrateParts`): a short headline, then the edges the step checked,
 * one line each, their edge, sum and result in columns (tabular numbers), the line that changed
 * something lit and the rest quiet. Screen readers read the whole step, headline, detail and every
 * line, whatever part of it is in sight.
 *
 * Three layouts (`StepLayout`) are being compared in the rework lab before one replaces the sentence
 * in the app's notebook; until then the app shows the sentence (`Notebook` without `steps`).
 * - receipt: on a phone's sheet, the headline alone at peek; the list at half, over the pages.
 * - tally: the headline and one quiet line that sums the checks up; a tap on it opens the list in place.
 * - fit: the headline and the list always; a phone's sheet is as tall as the step (up to 40% of the screen).
 * Beside the graph (desktop, a phone on its side) receipt and fit show the headline and the list.
 */
import { ChevronDown } from "lucide-react";
import type { CheckLine, StepParts } from "../../algorithms/engine";

export type StepLayout = "receipt" | "tally" | "fit";

/** How many edges a line of the list stands for: "two C → B edges", "5 edges", "A → B and B → C", "C → B". */
function edgesIn(road: string): number {
  // (A count leads a line that ends in "edges"; a node's name may be a number too: "10 → 5".)
  const counted = /^(two|\d+)\b.*\bedges$/.exec(road);
  if (counted) return counted[1] === "two" ? 2 : Number(counted[1]);
  return Math.max(1, (road.match(/[→–]/g) ?? []).length);
}

/** What "none of them changed anything" means for the algorithm, in its own word. */
function noneWord(algorithm: string): string {
  switch (algorithm) {
    case "dijkstra":
    case "bellman-ford":
    case "astar":
      return "none shorter";
    case "prims":
      return "none cheaper";
    case "bfs":
    case "dfs":
    case "bfs-pathfinding":
    case "dfs-pathfinding":
      return "none new";
    default:
      return "none changes anything";
  }
}

/**
 * The step's checks in one quiet line: "Checks 6 edges, none shorter"; with one edge, the edge and
 * its sum ("Checks 5 → 13: 2 + 8 = 10"); with more, how many and the one that changed something
 * ("Checks 3 edges; 5 → 13: 2 + 8 = 10"). "" when the step checks no edge.
 */
export function tallyOf(checks: readonly CheckLine[], algorithm: string): string {
  if (checks.length === 0) return "";
  const total = checks.reduce((sum, line) => sum + edgesIn(line.road), 0);
  const changed = checks.filter((line) => line.changed);
  const said = (line: CheckLine) => `${line.road}: ${line.sum || line.result}`;
  if (total === 1) return `Checks ${said(checks[0])}`;
  if (changed.length === 0) return `Checks ${total} edges, ${noneWord(algorithm)}`;
  const more = changed.length > 1 ? `, and ${changed.length - 1} more` : "";
  return `Checks ${total} edges; ${said(changed[0])}${more}`;
}

/** The edges a step checked, one line each, their parts in columns; the line that changed something lit. */
export function CheckList({ checks, id, srOnly = false, hidden = false, className }: {
  checks: readonly CheckLine[];
  id?: string;
  /** Out of sight, for screen readers only. */
  srOnly?: boolean;
  /** For sight only: screen readers read another copy (see receipt's sheet). */
  hidden?: boolean;
  className?: string;
}) {
  if (checks.length === 0) return null;
  return (
    <ul
      id={id}
      className={srOnly ? "sr-only" : ["nb-checks", className].filter(Boolean).join(" ")}
      aria-label="Edges checked"
      aria-hidden={hidden || undefined}
    >
      {checks.map((line, i) => (
        <li key={i} data-changed={line.changed || undefined}>
          <span className="nb-check-road">{line.road}</span>
          {/* Read as a pause between the columns. */}
          <span className="sr-only">, </span>
          <span className="nb-check-sum">{line.sum}</span>
          {line.sum && <span className="sr-only">, </span>}
          <span className="nb-check-result">{line.result}</span>
        </li>
      ))}
    </ul>
  );
}

export interface StepTextProps {
  /** The step's parts, node names already filled in. */
  step: StepParts;
  layout: StepLayout;
  algorithm: string;
  /** In a phone's sheet (receipt: the list goes under the head, see `Notebook`; the detail runs on after the headline). */
  inSheet: boolean;
  /** Tally: whether the list is open under the tally line. */
  listOpen: boolean;
  onListOpen: (open: boolean) => void;
  listId: string;
}

/** The step's headline, detail and list (or tally line), announced politely, whole, when it changes. */
export function StepText({ step, layout, algorithm, inSheet, listOpen, onListOpen, listId }: StepTextProps) {
  const tally = layout === "tally" ? tallyOf(step.checks, algorithm) : "";
  // Receipt's sheet shows its list under the head, at half; here it is for screen readers.
  const listSrOnly = (layout === "receipt" && inSheet) || (layout === "tally" && !listOpen);
  return (
    <div className="nb-step" data-layout={layout} aria-live="polite" aria-atomic="true">
      <p className="nb-words nb-headline">
        {step.headline}
        {step.detail && (
          <span className="nb-detail">
            <span className="sr-only">: </span>
            {step.detail}
          </span>
        )}
      </p>
      {tally && (
        <button
          type="button"
          className="nb-tally"
          aria-expanded={listOpen}
          aria-controls={listId}
          onClick={() => onListOpen(!listOpen)}
        >
          <span className="nb-tally-words">{tally}</span>
          <ChevronDown className="nb-tally-mark" aria-hidden="true" />
        </button>
      )}
      <CheckList checks={step.checks} id={listId} srOnly={listSrOnly} />
    </div>
  );
}

/**
 * An unseen copy of a step's text at peek (receipt: its headline; tally: its headline and tally line),
 * drawn by CSS from `data-room` so no search for the step's words finds it: the room at peek is the
 * run's longest one's.
 */
export function StepRoom({ step, layout, algorithm }: { step: StepParts; layout: StepLayout; algorithm: string }) {
  const tally = layout === "tally" ? tallyOf(step.checks, algorithm) : "";
  return (
    <div className="nb-step" data-layout={layout} data-room-copy aria-hidden="true">
      <p className="nb-words nb-headline" data-room={step.headline}>
        {step.detail && <span className="nb-detail" data-room={step.detail} />}
      </p>
      {tally && <p className="nb-tally" data-room={tally} />}
    </div>
  );
}
