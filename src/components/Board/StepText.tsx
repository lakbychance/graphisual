/**
 * How the notebook says a step: its parts (the engine's `narrateParts`), as a short headline (and a
 * detail line: the route, the visiting order, the tree's edges), then one quiet tally line that sums
 * up the edges the step checked ("Checks 4 edges, none shorter"). A tap on the tally line opens the
 * list of those edges in place, one line each, their edge, sum and result in columns (tabular
 * numbers), the line that changed something lit and the rest quiet; the list stays open from step to
 * step until it is tapped closed. Screen readers read the whole step, headline, detail and every line,
 * whether the list is open or not.
 */
import { ChevronDown } from "lucide-react";
import type { CheckLine, StepParts } from "../../algorithms/engine";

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
function CheckList({ checks, id, srOnly }: { checks: readonly CheckLine[]; id: string; srOnly: boolean }) {
  if (checks.length === 0) return null;
  return (
    <ul id={id} className={srOnly ? "sr-only" : "nb-checks"} aria-label="Edges checked">
      {checks.map((line, i) => (
        <li key={i} className="nb-check" data-changed={line.changed || undefined}>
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
  algorithm: string;
  /** Whether the list is open under the tally line. */
  listOpen: boolean;
  onListOpen: (open: boolean) => void;
  listId: string;
}

/** The step's headline, detail and tally line (and, opened, its list), announced politely, whole, when it changes. */
export function StepText({ step, algorithm, listOpen, onListOpen, listId }: StepTextProps) {
  const tally = tallyOf(step.checks, algorithm);
  return (
    <div className="nb-step" aria-live="polite" aria-atomic="true">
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
      <CheckList checks={step.checks} id={listId} srOnly={!listOpen} />
    </div>
  );
}

/**
 * An unseen copy of a step's headline (and detail) and tally line, and with `list` its list too, drawn
 * by CSS from `data-room` so no search for the step's words finds it: a phone sheet's room at peek is
 * the run's longest one's, so the sheet stays still from step to step, the list open or not.
 */
export function StepRoom({ step, algorithm, list }: { step: StepParts; algorithm: string; list: boolean }) {
  const tally = tallyOf(step.checks, algorithm);
  return (
    <div className="nb-step" data-room-copy aria-hidden="true">
      <p className="nb-words nb-headline" data-room={step.headline}>
        {step.detail && <span className="nb-detail" data-room={step.detail} />}
      </p>
      {tally && <p className="nb-tally" data-room={tally} />}
      {list && step.checks.length > 0 && (
        <div className="nb-checks">
          {step.checks.map((line, i) => (
            <p key={i} className="nb-check">
              <span className="nb-check-road" data-room={line.road} />
              <span className="nb-check-sum" data-room={line.sum} />
              <span className="nb-check-result" data-room={line.result} />
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
