// The two native modules the API client needs, for tests that run under `bun test`.
import { mock } from 'bun:test';

const store = new Map();

void mock.module('react-native', () => ({ Platform: { OS: 'ios' } }));
void mock.module('expo-secure-store', () => ({
  getItemAsync: async (key) => store.get(key) ?? null,
  setItemAsync: async (key, value) => void store.set(key, value),
  deleteItemAsync: async (key) => void store.delete(key),
}));
