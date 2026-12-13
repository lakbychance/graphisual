/**
 * The app's notifications. Every caller says them here, in the words and with the options it
 * always had; where they show depends on the theme. The Liquid theme's glass brings its own
 * stack of frosted notifications and takes them over while it is on the page (`takeToasts`, from
 * `src/liquid/toasts.tsx`); every other theme shows them as before.
 */
import { toast as plain } from "sonner";

type Options = {
  /** Shown again under the same id, a notification replaces the one that is showing. */
  id?: string;
  /** A button in the notification; pressing it closes the notification. */
  action?: { label: string; onClick: () => void };
  /** Runs when the learner closes it. */
  onDismiss?: () => void;
  /** Runs when its time is up. */
  onAutoClose?: () => void;
};
type Kind = "default" | "warning" | "error";

/** Whatever shows the notifications in place of the plain ones. */
export type ToastStand = {
  show: (kind: Kind, message: string, options: Options) => void;
  dismiss: (id?: string) => void;
};

let stand: ToastStand | null = null;
const listeners = new Set<() => void>();

/** Takes the notifications over (null: gives them back). */
export function takeToasts(next: ToastStand | null) {
  if (stand === next) return;
  // What is showing goes with the stand that showed it.
  if (stand) stand.dismiss();
  else plain.dismiss();
  stand = next;
  for (const listener of listeners) listener();
}
/** Whether the notifications are taken over (for `useSyncExternalStore`, with `watchToasts`). */
export const toastsTaken = () => !!stand;
export function watchToasts(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

const say =
  (kind: Kind) =>
  (message: string, options: Options = {}) => {
    if (stand) stand.show(kind, message, options);
    else if (kind === "default") plain(message, options);
    else plain[kind](message, options);
  };

export const toast = Object.assign(say("default"), {
  warning: say("warning"),
  error: say("error"),
  dismiss: (id?: string) =>
    stand ? stand.dismiss(id) : void plain.dismiss(id),
});
