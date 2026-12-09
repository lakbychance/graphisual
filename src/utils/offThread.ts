/**
 * A heavy, pure function worked out in a worker, so the page stays responsive while it thinks: the
 * same function, the same answer, only where it runs changes. The page side (`offThread`) makes the
 * worker the first time it is needed and matches each answer to its call; where no worker can be
 * made, or the worker fails, the function runs on the main thread instead. The worker file is one
 * line: `serveOffThread(fn)`.
 */

type Call<A, R> = { args: A; resolve: (result: R) => void; reject: (error: unknown) => void };
type Answer<R> = { id: number; result: R } | { id: number; failed: string };

/** In a worker file: answers each call with what `fn` gives for its arguments. */
export function serveOffThread<A extends unknown[], R>(fn: (...args: A) => R) {
  self.onmessage = ({ data }: MessageEvent<{ id: number; args: A }>) => {
    let answer: Answer<R>;
    try {
      answer = { id: data.id, result: fn(...data.args) };
    } catch (error) {
      answer = { id: data.id, failed: String(error) };
    }
    self.postMessage(answer);
  };
}

/**
 * `fn`, worked out in the worker `makeWorker` starts, whose file serves the same function. Write it
 * as `() => new Worker(new URL("./name.worker.ts", import.meta.url), { type: "module" })`, so the
 * bundler finds the file. `run` resolves with `fn`'s result; `warmUp` starts the worker once the page
 * is idle and has it work on `args` once (its answer unread), so the first call waits neither for the
 * worker to load nor for its code to warm up.
 */
export function offThread<A extends unknown[], R>(makeWorker: () => Worker, fn: (...args: A) => R) {
  /** The worker: not made yet (undefined), or none to be had (null, the main thread does the work). */
  let worker: Worker | null | undefined;
  const waiting = new Map<number, Call<A, R>>();
  let lastId = 0;

  const onMainThread = ({ args, resolve, reject }: Call<A, R>) => {
    try {
      resolve(fn(...args));
    } catch (error) {
      reject(error);
    }
  };

  /** The worker has failed: from now on the main thread does the work, starting with what it was given. */
  const giveUp = () => {
    worker?.terminate();
    worker = null;
    const left = [...waiting.values()];
    waiting.clear();
    left.forEach(onMainThread);
  };

  const workerNow = (): Worker | null => {
    if (worker !== undefined) return worker;
    try {
      worker = makeWorker();
    } catch {
      return (worker = null);
    }
    worker.onmessage = ({ data }: MessageEvent<Answer<R>>) => {
      const asked = waiting.get(data.id);
      if (!asked) return;
      waiting.delete(data.id);
      if ("result" in data) asked.resolve(data.result);
      else onMainThread(asked);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      giveUp();
    };
    worker.onmessageerror = giveUp;
    return worker;
  };

  const run = (...args: A) =>
    new Promise<R>((resolve, reject) => {
      const asked = { args, resolve, reject };
      const off = workerNow();
      if (!off) return onMainThread(asked);
      const id = ++lastId;
      waiting.set(id, asked);
      try {
        off.postMessage({ id, args });
      } catch {
        waiting.delete(id);
        onMainThread(asked);
      }
    });

  const warmUp = (...args: A) => {
    const start = () => {
      try {
        // Id 0 is never a call's, so its answer goes unread.
        workerNow()?.postMessage({ id: 0, args });
      } catch {
        // Only a warm-up: the first call finds out for itself.
      }
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(start, { timeout: 3000 });
    else setTimeout(start, 1500);
  };

  return { run, warmUp };
}
