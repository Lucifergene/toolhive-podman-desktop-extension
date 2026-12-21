/**
 * Svelte action: move focus to a screen's heading when the route mounts (a11y baseline:
 * focus follows route changes). tabindex=-1 makes the heading focusable without adding a tab stop.
 */
export function focusHeading(node: HTMLElement): void {
  if (!node.hasAttribute('tabindex')) node.tabIndex = -1;
  node.focus({ preventScroll: true });
}
