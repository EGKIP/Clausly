/* global jest */
// AsyncStorage is a native module; use the official in-memory mock in all tests.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
