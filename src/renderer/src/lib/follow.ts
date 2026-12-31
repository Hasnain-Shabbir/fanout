export interface ScrollBox {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

const NEAR_BOTTOM = 40

/**
 * Whether a log should keep following new output after a scroll. Only scrolling up lets go: a smooth scroll of our own
 * passes through positions far from the bottom, and must not count as the reader leaving.
 */
export function stillFollowing(was: boolean, previousTop: number, box: ScrollBox): boolean {
  if (box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_BOTTOM) return true
  return box.scrollTop < previousTop ? false : was
}
