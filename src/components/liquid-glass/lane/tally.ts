// (Graphisual fork) Counters for the tests (`?glassdebug` in the address; see lane.ts): how often the
// page is pictured, by whom, and how many pictures are handed to the glass's lane. Off, `tallyUp`
// does nothing.
const tally: Record<string, number> = {}
let on = false

/** Counts one of `what` (a picture of the page taken: 'band', 'mix', 'own', 'popup', 'around'; a control's own labels painted: 'lens'; a picture handed to the lane: 'handed'; …). */
export function tallyUp(what: string, by = 1) {
  if (on) tally[what] = (tally[what] ?? 0) + by
}
/** Starts the counting, and puts the counters on `window.__glassTally`. */
export function startTally() {
  on = true
  ;(window as { __glassTally?: Record<string, number> }).__glassTally = tally
}
export function endTally() {
  on = false
  for (const key of Object.keys(tally)) delete tally[key]
  delete (window as { __glassTally?: unknown }).__glassTally
}
