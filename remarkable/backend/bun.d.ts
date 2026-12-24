/** The one corner of bun:ffi appload.ts uses, so type-checking needs no extra dependency. */
declare module 'bun:ffi' {
  export function ptr(view: Uint8Array): number
  export function dlopen<T extends Record<string, { args: string[]; returns: string }>>(
    path: string,
    symbols: T,
  ): { symbols: { [K in keyof T]: (...args: number[]) => number } }
}
