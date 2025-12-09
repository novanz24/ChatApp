import React, { useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { ActivityIndicator, View } from "react-native";

// Import screens
import LoginScreen from "./screens/LoginScreen";
import ChatScreen from "./screens/ChatScreen";

// Import utilities
import { auth, onAuthStateChanged } from "./firebase";
import storage from "./storage";

// Definisi tipe navigasi
export type RootStackParamList = {
  Login: undefined;
  Chat: { name: string };
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Cek status login Firebase
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser);
        setLoading(false);
      } else {
        // Jika offline/logout, cek sesi lokal
        const savedSession = await storage.safeGetItem("@offline_session");
        if (savedSession) {
          setUser(JSON.parse(savedSession));
        } else {
          setUser(null);
        }
        setLoading(false);
      }
    });

    return () => unsub();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName={user ? "Chat" : "Login"}>
        <Stack.Screen 
          name="Login" 
          component={LoginScreen} 
          options={{ headerShown: false }} 
        />
        <Stack.Screen 
          name="Chat" 
          component={ChatScreen} 
          initialParams={user ? { name: user.displayName || user.email } : undefined}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}