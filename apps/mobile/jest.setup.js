// Test-only setup for jest-expo.
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// expo-crypto's native module is absent under Jest; Node's crypto gives real UUIDs.
jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));
