/** Only HTTP(S) links from user content may become clickable. */
export function webLink(value: string): string | undefined {
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password)
      return url.href;
  } catch {
    /* malformed links stay as text */
  }
  return undefined;
}
