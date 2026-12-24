import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DocumentListItem } from "./types";

// Offline read cache for the list. Contract titles and parties are sensitive, so:
// it is keyed by user id (never shown to another account), cleared on sign-out,
// and holds only the list columns, never contract text. iOS encrypts app files at
// rest with the device passcode (Data Protection).
const PREFIX = "clausly.documents.v1.";
const keyFor = (userId: string) => `${PREFIX}${userId}`;

// Sign-out must win over any request still in flight. Two mechanisms:
//  1. `epoch` bumps on every clear. A write carries the epoch it started under and
//     is dropped if a clear happened since, so a late response cannot recreate the
//     erased cache.
//  2. Reads, writes and clears run through one queue, so a clear that is already
//     running finishes before the next session's first write, and a write that has
//     already started finishes before the clear removes it.
let epoch = 0;
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

/** Capture before starting a fetch, and pass to `writeDocumentsCache`. */
export const currentCacheEpoch = () => epoch;

export function readDocumentsCache(userId: string): Promise<DocumentListItem[] | null> {
  return enqueue(async () => {
    try {
      const raw = await AsyncStorage.getItem(keyFor(userId));
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DocumentListItem[]) : null;
    } catch {
      return null; // a corrupt or unreadable cache is the same as no cache
    }
  });
}

export function writeDocumentsCache(
  userId: string,
  items: DocumentListItem[],
  startedAtEpoch: number = epoch,
): Promise<void> {
  return enqueue(async () => {
    if (startedAtEpoch !== epoch) return; // signed out since this fetch began
    try {
      await AsyncStorage.setItem(keyFor(userId), JSON.stringify(items));
    } catch {
      // Caching is best-effort.
    }
  });
}

export function clearDocumentsCache(): Promise<void> {
  epoch += 1;
  return enqueue(async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const mine = keys.filter((key) => key.startsWith(PREFIX));
      if (mine.length > 0) await AsyncStorage.multiRemove(mine);
    } catch {
      // Nothing more to do; the next sign-in is keyed by its own user id.
    }
  });
}
