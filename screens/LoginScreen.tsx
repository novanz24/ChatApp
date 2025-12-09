import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../App";
import storage from "../storage";
import {
  auth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "../firebase";

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

export default function LoginScreen({ navigation }: Props) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isRegister, setIsRegister] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [autoLoginAttempted, setAutoLoginAttempted] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        // Load saved credentials for auto-login
        const saved = await storage.safeGetItem("@username");
        if (saved) setUsername(saved);
        
        const credRaw = await storage.safeGetItem("@cred");
        const rememberPref = await storage.safeGetItem("@remember_me");
        
        if (credRaw && rememberPref === "true") {
          try {
            const cred = JSON.parse(credRaw);
            if (cred?.email && cred?.password) {
              const uname = cred.email.split("@")[0];
              setUsername(uname);
              setPassword(cred.password);
              setRememberMe(true);
              // Auto-login after a short delay
              setTimeout(() => {
                handleAutoLogin(uname, cred.email, cred.password);
              }, 500);
            }
          } catch (e) {}
        }
      } catch (e) {}
      setAutoLoginAttempted(true);
    })();
  }, []);

  const buildEmail = (u: string) => `${u}@local.chatapp`;

  const handleAutoLogin = async (uname: string, email: string, pwd: string) => {
    try {
      setLoading(true);
      await signInWithEmailAndPassword(auth, email, pwd);
      const firebaseUser = auth.currentUser;
      if (firebaseUser) {
        await storage.safeSetItem(
          "@offline_session",
          JSON.stringify({
            displayName: firebaseUser.displayName ?? uname,
            email,
            uid: firebaseUser.uid,
          })
        );
      }
      navigation.navigate("Chat", { name: uname });
    } catch (err: any) {
      console.warn("Auto-login failed", err);
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    setError(null);
    const u = username.trim();
    if (!u) return setError("Masukkan username");
    if (!password) return setError("Masukkan password");

    const email = buildEmail(u);

    try {
      setLoading(true);
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (cred.user) {
          await updateProfile(cred.user, { displayName: u });
          await storage.safeSetItem(
            "@offline_session",
            JSON.stringify({ displayName: u, email, uid: cred.user.uid })
          );
        }
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        const firebaseUser = auth.currentUser;
        if (firebaseUser) {
          await storage.safeSetItem(
            "@offline_session",
            JSON.stringify({
              displayName: firebaseUser.displayName ?? u,
              email,
              uid: firebaseUser.uid,
            })
          );
        }
      }

      // Save credentials if "Remember Me" is checked
      await storage.safeSetItem("@username", u);
      await storage.safeSetItem("@cred", JSON.stringify({ email, password }));
      if (rememberMe) {
        await storage.safeSetItem("@remember_me", "true");
      } else {
        await storage.safeSetItem("@remember_me", "false");
      }

      setLoading(false);
      navigation.navigate("Chat", { name: u });
    } catch (err: any) {
      setLoading(false);
      const code = err?.code ?? "";
      if (
        code === "auth/wrong-password" ||
        code === "auth/user-not-found" ||
        code === "auth/invalid-email"
      ) {
        setError("Email atau password salah");
      } else if (code === "auth/weak-password") {
        setError("Password terlalu lemah (minimal 6 karakter)");
      } else if (code === "auth/email-already-in-use") {
        setError("Email sudah terdaftar");
      } else {
        console.warn("Auth unexpected error", err);
        setError(err?.message ?? "Terjadi kesalahan, coba lagi");
      }
    }
  };

  if (loading && !autoLoginAttempted) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.appTitle}>ChatApp</Text>
          <Text style={styles.appSubtitle}>{isRegister ? "Buat Akun Baru" : "Masuk ke Akun"}</Text>
        </View>

        {/* Form */}
        <View style={styles.form}>
          {/* Username Input */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Username</Text>
            <TextInput
              style={styles.input}
              placeholder="Masukkan username"
              placeholderTextColor="#999"
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              editable={!loading}
            />
          </View>

          {/* Password Input */}
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordWrapper}>
              <TextInput
                style={styles.passwordInput}
                placeholder="Masukkan password"
                placeholderTextColor="#999"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                editable={!loading}
              />
              <TouchableOpacity
                onPress={() => setShowPassword((v) => !v)}
                style={styles.showHideBtn}
              >
                <Text style={styles.showHideBtnText}>{showPassword ? "Sembunyikan" : "Tampilkan"}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Remember Me Checkbox */}
          {!isRegister && (
            <TouchableOpacity
              style={styles.checkboxContainer}
              onPress={() => setRememberMe(!rememberMe)}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                {rememberMe && <Text style={styles.checkmark}>✓</Text>}
              </View>
              <Text style={styles.checkboxLabel}>Ingat saya (auto-login)</Text>
            </TouchableOpacity>
          )}

          {/* Error Message */}
          {error ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, loading && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.submitBtnText}>{isRegister ? "Daftar" : "Masuk"}</Text>
            )}
          </TouchableOpacity>

          {/* Toggle Register/Login */}
          <TouchableOpacity
            style={styles.toggleBtn}
            onPress={() => {
              setIsRegister((v) => !v);
              setError(null);
            }}
            disabled={loading}
          >
            <Text style={styles.toggleBtnText}>
              {isRegister ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  header: {
    alignItems: "center",
    marginBottom: 40,
  },
  appTitle: {
    fontSize: 36,
    fontWeight: "700",
    color: "#007AFF",
    marginBottom: 8,
  },
  appSubtitle: {
    fontSize: 16,
    color: "#666",
    fontWeight: "500",
  },
  form: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  inputContainer: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: "#333",
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 12,
    borderRadius: 8,
    color: "#000",
    fontSize: 14,
    backgroundColor: "#fafafa",
  },
  passwordWrapper: {
    position: "relative",
    flexDirection: "row",
    alignItems: "center",
  },
  passwordInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 12,
    borderRadius: 8,
    color: "#000",
    fontSize: 14,
    backgroundColor: "#fafafa",
  },
  showHideBtn: {
    position: "absolute",
    right: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  showHideBtnText: {
    color: "#007AFF",
    fontWeight: "600",
    fontSize: 12,
  },
  checkboxContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderWidth: 2,
    borderColor: "#007AFF",
    borderRadius: 4,
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
  },
  checkboxChecked: {
    backgroundColor: "#007AFF",
  },
  checkmark: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "bold",
  },
  checkboxLabel: {
    fontSize: 14,
    color: "#333",
    fontWeight: "500",
  },
  errorContainer: {
    backgroundColor: "#fee",
    borderLeftWidth: 4,
    borderLeftColor: "#f00",
    padding: 12,
    borderRadius: 6,
    marginBottom: 20,
  },
  errorText: {
    color: "#c33",
    fontSize: 14,
    fontWeight: "500",
  },
  submitBtn: {
    backgroundColor: "#007AFF",
    padding: 14,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    minHeight: 48,
  },
  submitBtnDisabled: {
    backgroundColor: "#ccc",
  },
  submitBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
  toggleBtn: {
    paddingVertical: 12,
    alignItems: "center",
  },
  toggleBtnText: {
    color: "#007AFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
