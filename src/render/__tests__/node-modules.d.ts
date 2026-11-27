// Types minimaux pour audio.test.ts : @types/node n'est pas chargé par tsconfig.app.json,
// et l'activer typerait setInterval en NodeJS.Timeout dans tout src/.
declare module 'node:fs' {
  interface FileBytes {
    subarray(start?: number, end?: number): FileBytes;
    toString(encoding: 'ascii', start?: number, end?: number): string;
    readonly length: number;
    readUInt16LE(offset: number): number;
    readUInt32LE(offset: number): number;
    readInt16LE(offset: number): number;
  }
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string): FileBytes;
}

declare module 'node:path' {
  export function join(...paths: string[]): string;
}

declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}
