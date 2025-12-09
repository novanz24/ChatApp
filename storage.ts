import AsyncStorage from "@react-native-async-storage/async-storage";

const storage = {
  safeSetItem: async (key: string, value: string): Promise<void> => {
    try {
      await AsyncStorage.setItem(key, value);
    } catch (e) {
      console.warn("Storage.setItem error:", e);
    }
  },

  safeGetItem: async (key: string): Promise<string | null> => {
    try {
      const value = await AsyncStorage.getItem(key);
      return value;
    } catch (e) {
      console.warn("Storage.getItem error:", e);
      return null;
    }
  },

  safeRemoveItem: async (key: string): Promise<void> => {
    try {
      await AsyncStorage.removeItem(key);
    } catch (e) {
      console.warn("Storage.removeItem error:", e);
    }
  },

  safeClear: async (): Promise<void> => {
    try {
      await AsyncStorage.clear();
    } catch (e) {
      console.warn("Storage.clear error:", e);
    }
  },
};

export default storage;
