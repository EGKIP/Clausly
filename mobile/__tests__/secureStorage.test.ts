import * as SecureStore from "expo-secure-store";
import { secureStorage } from "../src/auth/secureStorage";

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
    __store: store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;
const KEY = "sb-test-auth-token";

beforeEach(() => store.clear());

describe("secureStorage", () => {
  it("returns null when nothing is stored", async () => {
    expect(await secureStorage.getItem(KEY)).toBeNull();
  });

  it("round-trips a value larger than one Keychain chunk", async () => {
    const value = JSON.stringify({ token: "x".repeat(5000) });
    await secureStorage.setItem(KEY, value);
    expect(store.size).toBeGreaterThan(2);
    expect(await secureStorage.getItem(KEY)).toBe(value);
  });

  it("keeps every stored chunk under SecureStore's 2 KB guidance", async () => {
    await secureStorage.setItem(KEY, "y".repeat(9000));
    for (const value of store.values()) expect(value.length).toBeLessThanOrEqual(1800);
  });

  it("removes leftover chunks when the value shrinks", async () => {
    await secureStorage.setItem(KEY, "a".repeat(6000));
    await secureStorage.setItem(KEY, "short");
    expect(await secureStorage.getItem(KEY)).toBe("short");
    expect(store.size).toBe(2); // one chunk + the count
  });

  it("removeItem deletes the whole session", async () => {
    await secureStorage.setItem(KEY, "z".repeat(4000));
    await secureStorage.removeItem(KEY);
    expect(store.size).toBe(0);
    expect(await secureStorage.getItem(KEY)).toBeNull();
  });

  it("treats a torn write as no session", async () => {
    await secureStorage.setItem(KEY, "q".repeat(4000));
    store.delete(`${KEY}.1`);
    expect(await secureStorage.getItem(KEY)).toBeNull();
  });

  it("stores items as this-device-only Keychain entries", async () => {
    await secureStorage.setItem(KEY, "value");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
    );
  });
});
