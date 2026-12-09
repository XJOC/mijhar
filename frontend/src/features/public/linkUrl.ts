/** The address a visitor opens. The server hands out the token only once; the page builds the rest from its own origin. */
export function publicLinkUrl(token: string, origin: string = window.location.origin): string {
  return `${origin}/p/${token}`;
}
