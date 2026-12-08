/**
 * Small scrolling helpers so a person never has to hunt for what they just opened.
 * They only move the screen; they never change any data or behaviour.
 */

/** After a panel opens (khata, Girvi details), bring it to the top of the screen. */
export function revealPanel(selector: string, delay = 80): void {
  setTimeout(() => {
    const el = document.querySelector(selector);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, delay);
}

/** After a panel closes, bring the row that opened it back to the middle of the screen. */
export function restoreTo(selector: string, delay = 80): void {
  setTimeout(() => {
    // The same record can exist twice (table row and phone card); use the one that is actually visible.
    const match = Array.from(document.querySelectorAll(selector)).find(el => el.getClientRects().length > 0);
    if (match) match.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, delay);
}