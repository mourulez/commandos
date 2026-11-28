// Shared helpers for the game's text formats (MIS, VOL, SEC).
// Everything in src/formats is pure TypeScript with relative `.ts` imports, so the same code
// runs in the browser (Vite) and in the offline tools (Node with type stripping).

/** The game's text files are Latin-1 with CRLF line breaks. */
export function decodeLatin1(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes)
}

/** Splits on CRLF or LF, keeping empty lines so line numbers in errors match the file. */
export function splitLines(text: string): string[] {
  return text.split(/\r?\n/)
}

export class FormatError extends Error {
  constructor(format: string, message: string, line?: number) {
    super(line === undefined ? `${format}: ${message}` : `${format}:${line}: ${message}`)
    this.name = 'FormatError'
  }
}

/** Parses a number, failing loudly instead of producing NaN. */
export function toNumber(raw: string, format: string, line?: number): number {
  const value = Number(raw.trim())
  if (raw.trim() === '' || !Number.isFinite(value)) {
    throw new FormatError(format, `expected a number, got "${raw}"`, line)
  }
  return value
}
