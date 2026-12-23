// Test-only setup for jest-expo.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// expo-crypto's native module is absent under Jest; Node's crypto gives real UUIDs.
jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));
// On device, expo-sqlite/localStorage/install provides localStorage for persisted stores; Jest gets an in-memory one.
if (!globalThis.localStorage) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };
}
// The native localStorage shim is replaced by the in-memory one above.
jest.mock('expo-sqlite/localStorage/install', () => ({}));
