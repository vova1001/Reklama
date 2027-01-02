const errorTypes = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'URIError']);

// Only the coarse error class and numeric coordinates can cross the network.
export function browserSignal(reason: unknown, rejection: boolean, source: string, line: number, column: number, origin: string): string {
  let kind = rejection ? 'UnhandledRejection' : 'Error';
  try {
    if (reason instanceof Error) {
      const name = reason.name;
      if (typeof name === 'string' && errorTypes.has(name)) kind = name;
      if (!source && typeof reason.stack === 'string') {
        const match = reason.stack.slice(0, 4096).match(/(https?:\/\/[^\s()]+\/_next\/static\/chunks\/[^\s():?#]+\.js):(\d{1,6}):(\d{1,8})\b/);
        if (match) {
          source = match[1];
          line = Number(match[2]);
          column = Number(match[3]);
        }
      }
    }
    const url = new URL(source);
    if (url.origin === origin && url.pathname.startsWith('/_next/static/chunks/') && url.pathname.endsWith('.js') &&
        Number.isInteger(line) && line > 0 && line <= 999999 &&
        Number.isInteger(column) && column >= 0 && column <= 99999999) {
      return `${kind}:${line}:${column}`;
    }
  } catch {
    // Invalid source or an exception with a throwing getter.
  }
  return `${kind}:0:0`;
}
