import AsyncStorage from "@react-native-async-storage/async-storage";
import type { DocumentListItem } from "./types";

// Offline read cache for the list. Contract titles and parties are sensitive, so:
// it is keyed by user id (never shown to another account), cleared on sign-out,
// and holds only the list columns, never contract text. iOS encrypts app files at
// rest with the device passcode (Data Protection).
const PREFIX = "clausly.documents.v1.";
const keyFor = (userId: string) => `${PREFIX}${userId}`;

export async function readDocumentsCache(userId: string): Promise<DocumentListItem[] | null> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DocumentListItem[]) : null;
  } catch {
    return null; // a corrupt or unreadable cache is the same as no cache
  }
}

export async function writeDocumentsCache(userId: string, items: DocumentListItem[]): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(items));
  } catch {
    // Caching is best-effort.
  }
}

export async function clearDocumentsCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((key) => key.startsWith(PREFIX));
    if (mine.length > 0) await AsyncStorage.multiRemove(mine);
  } catch {
    // Nothing more to do; the next sign-in is keyed by its own user id.
  }
}
