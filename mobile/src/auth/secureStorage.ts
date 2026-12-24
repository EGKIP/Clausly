import * as SecureStore from "expo-secure-store";

// Supabase persists the session as one JSON string that can exceed SecureStore's
// ~2 KB per-value guidance, so values are split into chunks. Everything lives in
// the iOS Keychain; nothing is written to AsyncStorage or logged.
const CHUNK_SIZE = 1800;

const countKey = (key: string) => `${key}.chunks`;
const chunkKey = (key: string, index: number) => `${key}.${index}`;

// Keychain items are readable only while the device is unlocked, and are not
// migrated to a new device via backup.
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = Number(await SecureStore.getItemAsync(countKey(key), OPTIONS));
    if (!Number.isInteger(count) || count <= 0) return null;
    const parts: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const part = await SecureStore.getItemAsync(chunkKey(key, index), OPTIONS);
      if (part === null) return null; // torn write: treat as no session
      parts.push(part);
    }
    return parts.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    const previous = Number(await SecureStore.getItemAsync(countKey(key), OPTIONS));
    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }
    for (let index = 0; index < chunks.length; index += 1) {
      await SecureStore.setItemAsync(chunkKey(key, index), chunks[index], OPTIONS);
    }
    await SecureStore.setItemAsync(countKey(key), String(chunks.length), OPTIONS);
    // Drop leftover chunks if the new value is shorter than the old one.
    if (Number.isInteger(previous)) {
      for (let index = chunks.length; index < previous; index += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, index), OPTIONS);
      }
    }
  },

  async removeItem(key: string): Promise<void> {
    const count = Number(await SecureStore.getItemAsync(countKey(key), OPTIONS));
    await SecureStore.deleteItemAsync(countKey(key), OPTIONS);
    if (Number.isInteger(count)) {
      for (let index = 0; index < count; index += 1) {
        await SecureStore.deleteItemAsync(chunkKey(key, index), OPTIONS);
      }
    }
  },
};
