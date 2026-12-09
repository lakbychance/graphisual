/** Tidy's layout (`tidyLayout`), worked out in a worker for `tidyRequest.ts` (see `offThread`). */
import { serveOffThread } from "../offThread";
import { tidyLayout } from "./tidy";

serveOffThread(tidyLayout);
