import type { BoardElement, Point } from './types.ts';

export const FILE_TYPE = 'inkboard';
export const FILE_VERSION = 1;

export interface BoardFile {
  type: typeof FILE_TYPE;
  version: number;
  elements: BoardElement[];
}

export function toFile(elements: BoardElement[]): BoardFile {
  return { type: FILE_TYPE, version: FILE_VERSION, elements };
}

// --- Validation ---------------------------------------------------------------
// Files and links come from outside, so every element is checked before it reaches the board.

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isPoint = (v: unknown): v is Point => typeof v === 'object' && v !== null && isNum((v as Point).x) && isNum((v as Point).y);
const COLOR = /^(#[0-9a-f]{3,8}|transparent)$/i;

function isElement(v: unknown): v is BoardElement {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  const styleOk =
    isStr(e.id) &&
    isStr(e.stroke) &&
    COLOR.test(e.stroke) &&
    isStr(e.fill) &&
    COLOR.test(e.fill) &&
    isNum(e.strokeWidth) &&
    ['solid', 'dashed', 'dotted'].includes(e.strokeStyle as string) &&
    isNum(e.opacity) &&
    isNum(e.fontSize);
  if (!styleOk) return false;
  switch (e.type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond':
      return isNum(e.x) && isNum(e.y) && isNum(e.width) && isNum(e.height) && isStr(e.label);
    case 'arrow':
    case 'line':
      return (
        Array.isArray(e.points) &&
        e.points.length === 2 &&
        e.points.every(isPoint) &&
        (e.startBinding === null || isStr(e.startBinding)) &&
        (e.endBinding === null || isStr(e.endBinding))
      );
    case 'pen':
      return Array.isArray(e.points) && e.points.length > 0 && e.points.every(isPoint);
    case 'text':
      return isNum(e.x) && isNum(e.y) && isStr(e.text);
    default:
      return false;
  }
}

/** Parses a saved board. Throws a readable error if the data is not a valid board. */
export function parseBoard(data: unknown): BoardElement[] {
  if (typeof data !== 'object' || data === null || (data as BoardFile).type !== FILE_TYPE) {
    throw new Error('This is not an Inkboard file.');
  }
  const file = data as BoardFile;
  if (!isNum(file.version) || file.version > FILE_VERSION) throw new Error('This file was made by a newer version of Inkboard.');
  if (!Array.isArray(file.elements) || !file.elements.every(isElement)) throw new Error('The file is damaged and could not be opened.');
  // Drop arrow links that point at elements which aren't in the file.
  const ids = new Set(file.elements.map((e) => e.id));
  return file.elements.map((e) =>
    e.type === 'arrow' || e.type === 'line'
      ? {
          ...e,
          startBinding: e.startBinding && ids.has(e.startBinding) ? e.startBinding : null,
          endBinding: e.endBinding && ids.has(e.endBinding) ? e.endBinding : null,
        }
      : e
  );
}

// --- Share links ----------------------------------------------------------------
// The board is compressed and stored in the URL fragment (#board=…). The fragment is
// never sent to a server, so sharing needs no backend and the drawing stays private.

export const SHARE_PREFIX = '#board=';
/** Largest board a link may unpack to. A small link can otherwise expand to gigabytes and freeze the tab. */
export const MAX_SHARE_BYTES = 5_000_000;

function toBase64Url(bytes: Uint8Array) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const source = new ReadableStream<BufferSource>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  let size = 0;
  const limited = source.pipeThrough(stream).pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.length;
        if (size > MAX_SHARE_BYTES) throw new Error('The board is too big for an Inkboard link.');
        controller.enqueue(chunk);
      },
    })
  );
  return new Uint8Array(await new Response(limited).arrayBuffer());
}

/** Rounds coordinates to one decimal; nobody needs more and it shortens links a lot. */
function compact(elements: BoardElement[]) {
  return JSON.stringify(toFile(elements), (_key, value) => (typeof value === 'number' ? Math.round(value * 10) / 10 : value));
}

export async function encodeShare(elements: BoardElement[]): Promise<string> {
  const json = new TextEncoder().encode(compact(elements));
  return SHARE_PREFIX + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

export async function decodeShare(hash: string): Promise<BoardElement[]> {
  if (!hash.startsWith(SHARE_PREFIX)) throw new Error('Not a board link.');
  try {
    const bytes = await pipe(fromBase64Url(hash.slice(SHARE_PREFIX.length)), new DecompressionStream('deflate-raw'));
    return parseBoard(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (err) {
    throw err instanceof Error && err.message.includes('Inkboard') ? err : new Error('The link is broken or incomplete.');
  }
}

// --- Autosave -------------------------------------------------------------------

export const STORAGE_KEY = 'inkboard:board';

export function loadSaved(storage: Storage = localStorage): BoardElement[] | null {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? parseBoard(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function save(elements: BoardElement[], storage: Storage = localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(toFile(elements)));
  } catch {
    // Storage full or blocked (private mode). The board still works, it just isn't kept.
  }
}
