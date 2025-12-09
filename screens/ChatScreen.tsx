import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Alert,
  Image,
  ActivityIndicator,
  SafeAreaView,
} from "react-native";
import storage from "../storage";
import { auth, signOut } from "../firebase";

import {
  addDoc,
  serverTimestamp,
  query,
  orderBy,
  onSnapshot,
} from "../firebase";
import { messagesCollection } from "../firebase";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList } from "../App";
import { launchImageLibrary } from "react-native-image-picker";

type MessageType = {
  id: string;
  text?: string;
  imageBase64?: string;
  imageMime?: string;
  type?: "text" | "image";
  user: string;
  createdAt: { seconds: number; nanoseconds: number } | null;
};

const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB limit to avoid oversized base64 payloads

type Props = NativeStackScreenProps<RootStackParamList, "Chat">;

export default function ChatScreen({ route, navigation }: Props) {
  // prefer route param, fallback to firebase auth displayName or email prefix
  const routeName = route.params?.name;
  const firebaseUser = auth.currentUser;
  const name = routeName ?? firebaseUser?.displayName ?? (firebaseUser?.email ? firebaseUser.email.split("@")[0] : "User");

  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<MessageType[]>([]);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const listRef = useRef<FlatList<any> | null>(null);

  useEffect(() => {
    // load cached messages first (offline support)
    (async () => {
      try {
        const raw = await storage.safeGetItem("@chat_messages");
        if (raw) {
          const parsed: MessageType[] = JSON.parse(raw);
          setMessages(parsed);
        }
      } catch (e) {
        // ignore
      }
      setIsLoading(false);
    })();

    const q = query(messagesCollection, orderBy("createdAt", "asc"));

    const unsub = onSnapshot(q, (snapshot) => {
      const list: MessageType[] = [];
      snapshot.forEach((doc) => {
        list.push({
          id: doc.id,
          ...(doc.data() as Omit<MessageType, "id">),
        });
      });

      setMessages(list);
      // persist latest messages locally for offline
      try {
        storage.safeSetItem("@chat_messages", JSON.stringify(list));
      } catch (e) {
        // ignore
      }
    });

    const onKeyboardShow = (e: any) => {
      const height = e?.endCoordinates?.height || 0;
      setKeyboardHeight(height);
      setTimeout(() => {
        try {
          if ((listRef.current as any)?.scrollToEnd) {
            (listRef.current as any).scrollToEnd({ animated: true });
          } else if ((listRef.current as any)?.scrollToOffset) {
            (listRef.current as any).scrollToOffset({ offset: 999999, animated: true });
          }
        } catch (e) {
          // ignore
        }
      }, 120);
    };

    const onKeyboardHide = () => {
      setKeyboardHeight(0);
    };

    const kbShow = Keyboard.addListener("keyboardDidShow", onKeyboardShow);
    const kbHide = Keyboard.addListener("keyboardDidHide", onKeyboardHide);

    // also try to flush any pending messages saved while offline
    (async () => {
      try {
        const pendingRaw = await storage.safeGetItem("@pending_messages");
        if (pendingRaw) {
          const pending: MessageType[] = JSON.parse(pendingRaw);
          if (Array.isArray(pending) && pending.length) {
            const remaining: MessageType[] = [];
            for (const m of pending) {
              try {
                const payload: any = {
                  user: m.user,
                  createdAt: serverTimestamp(),
                  type: m.type ?? (m.imageBase64 ? "image" : "text"),
                };
                if (m.text) payload.text = m.text;
                if (m.imageBase64) payload.imageBase64 = m.imageBase64;
                if (m.imageMime) payload.imageMime = m.imageMime;
                await addDoc(messagesCollection, payload);
              } catch (err) {
                remaining.push(m);
              }
            }
            if (remaining.length) {
              await storage.safeSetItem("@pending_messages", JSON.stringify(remaining));
            } else {
              await storage.safeRemoveItem("@pending_messages");
            }
          }
        }
      } catch (e) {
        // ignore
      }
    })();

    return () => {
      unsub();
      kbShow.remove();
      try { kbHide.remove(); } catch (e) {}
    };
  }, []);

  const sendMessage = async () => {
    if (!message.trim()) return;

    const payload = {
      text: message,
      user: name,
      type: "text" as const,
      createdAt: serverTimestamp(),
    };

    setIsSending(true);
    let sent = false;
    try {
      await addDoc(messagesCollection, payload);
      sent = true;
    } catch (e) {
      // network error — queue locally
      try {
        const raw = await storage.safeGetItem("@pending_messages");
        const pending: MessageType[] = raw ? JSON.parse(raw) : [];
        pending.push({ 
          id: Date.now().toString(), 
          text: message, 
          user: name, 
          type: "text", 
          createdAt: null 
        });
        await storage.safeSetItem("@pending_messages", JSON.stringify(pending));
      } catch (ee) {
        // ignore
      }
    }

    // always update local UI and cache
    try {
      const next: MessageType[] = [
        ...messages,
        {
          id: Date.now().toString(),
          text: message,
          user: name,
          type: "text",
          createdAt: sent ? null : null,
        },
      ];
      setMessages(next);
      storage.safeSetItem("@chat_messages", JSON.stringify(next));
    } catch (e) {
      // ignore
    }

    setMessage("");
    setIsSending(false);
  };

  const handleLogout = useCallback(async () => {
    Alert.alert(
      "Logout",
      "Apakah Anda yakin ingin logout?",
      [
        { text: "Batal", onPress: () => {}, style: "cancel" },
        {
          text: "Logout",
          onPress: async () => {
            try {
              await signOut(auth);
              await storage.safeRemoveItem("@cred");
              await storage.safeRemoveItem("@offline_session");
              await storage.safeSetItem("@remember_me", "false");
              navigation.navigate("Login");
            } catch (e) {
              console.warn("Sign out failed", e);
              Alert.alert("Gagal", "Tidak bisa logout.");
            }
          },
          style: "destructive",
        },
      ]
    );
  }, [navigation]);

  const sendImage = useCallback(async () => {
    try {
      const res = await launchImageLibrary({ 
        mediaType: "photo", 
        includeBase64: true, 
        selectionLimit: 1,
        quality: 0.8,
      });
      if (res.didCancel) return;

      const asset = res.assets?.[0];
      if (!asset?.base64) {
        Alert.alert("Gagal", "Tidak bisa membaca gambar.");
        return;
      }

      if (asset.fileSize && asset.fileSize > MAX_IMAGE_SIZE) {
        Alert.alert("Ukuran terlalu besar", "Pilih gambar di bawah 5MB.");
        return;
      }

      setIsSending(true);
      const payload = {
        imageBase64: asset.base64,
        imageMime: asset.type ?? "image/jpeg",
        type: "image" as const,
        user: name,
        createdAt: serverTimestamp(),
      };

      let sent = false;
      try {
        await addDoc(messagesCollection, payload);
        sent = true;
      } catch (e) {
        try {
          const raw = await storage.safeGetItem("@pending_messages");
          const pending: MessageType[] = raw ? JSON.parse(raw) : [];
          pending.push({
            id: Date.now().toString(),
            imageBase64: asset.base64,
            imageMime: asset.type ?? "image/jpeg",
            type: "image",
            user: name,
            createdAt: null,
          });
          await storage.safeSetItem("@pending_messages", JSON.stringify(pending));
        } catch (ee) {
          // ignore
        }
      }

      try {
        const next: MessageType[] = [
          ...messages,
          {
            id: Date.now().toString(),
            imageBase64: asset.base64,
            imageMime: asset.type ?? "image/jpeg",
            type: "image",
            user: name,
            createdAt: sent ? null : null,
          },
        ];
        setMessages(next);
        storage.safeSetItem("@chat_messages", JSON.stringify(next));
      } catch (e) {
        // ignore
      }

      setIsSending(false);
    } catch (e) {
      setIsSending(false);
      Alert.alert("Gagal", "Tidak bisa memilih gambar.");
    }
  }, [messages, name]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: "Chat",
      headerBackVisible: false,
      headerRight: () => (
        <TouchableOpacity 
          onPress={handleLogout}
          style={styles.logoutBtn}
        >
          <Text style={styles.logoutBtnText}>Logout</Text>
        </TouchableOpacity>
      ),
    });
  }, [navigation, handleLogout]);

  const renderItem = ({ item }: { item: MessageType }) => {
    const isMyMessage = item.user === name;
    return (
      <View
        style={[
          styles.msgBox,
          isMyMessage ? styles.myMsg : styles.otherMsg,
        ]}
      >
        {!isMyMessage && (
          <Text style={styles.sender}>{item.user}</Text>
        )}
        {item.text ? (
          <Text style={styles.messageText}>{item.text}</Text>
        ) : null}
        {item.imageBase64 ? (
          <Image
            source={{ uri: `data:${item.imageMime ?? "image/jpeg"};base64,${item.imageBase64}` }}
            style={styles.image}
            resizeMode="contain"
          />
        ) : null}
        <Text style={styles.messageTime}>
          {item.createdAt ? new Date(item.createdAt.seconds * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '...'}
        </Text>
      </View>
    );
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f5" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 80 : -9999}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          style={{ flex: 1 }}
          contentContainerStyle={{ 
            padding: 12, 
            paddingBottom: 12 + keyboardHeight,
            flexGrow: 1,
            justifyContent: messages.length === 0 ? 'center' : 'flex-start',
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>Belum ada pesan</Text>
              <Text style={styles.emptySubtext}>Mulai percakapan dengan mengirim pesan pertama Anda</Text>
            </View>
          }
          onContentSizeChange={() => {
            try {
              if ((listRef.current as any)?.scrollToEnd) {
                (listRef.current as any).scrollToEnd({ animated: true });
              } else if ((listRef.current as any)?.scrollToOffset) {
                (listRef.current as any).scrollToOffset({ offset: 999999, animated: true });
              }
            } catch (e) {
              // ignore
            }
          }}
        />

        {/* Input Area */}
        <View style={[styles.inputRow, { marginBottom: keyboardHeight }]}> 
          <TextInput
            style={styles.input}
            placeholder="Ketik pesan..."
            placeholderTextColor="#999"
            value={message}
            onChangeText={setMessage}
            multiline
            maxLength={500}
            editable={!isSending}
            onFocus={() => setTimeout(() => {
              try {
                if ((listRef.current as any)?.scrollToEnd) {
                  (listRef.current as any).scrollToEnd({ animated: true });
                } else if ((listRef.current as any)?.scrollToOffset) {
                  (listRef.current as any).scrollToOffset({ offset: 999999, animated: true });
                }
              } catch (e) {}
            }, 50)}
          />
          <View style={styles.actionButtons}>
            <TouchableOpacity 
              onPress={sendImage}
              style={[styles.iconBtn, isSending && styles.iconBtnDisabled]}
              disabled={isSending}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#007AFF" />
              ) : (
                <Text style={styles.iconBtnText}>🖼️</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity 
              onPress={sendMessage}
              style={[styles.sendBtn, (!message.trim() || isSending) && styles.sendBtnDisabled]}
              disabled={!message.trim() || isSending}
            >
              {isSending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.sendBtnText}>Kirim</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f5f5f5",
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 20,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: "600",
    color: "#333",
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: "#999",
    textAlign: "center",
  },
  logoutBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    borderRadius: 6,
    backgroundColor: "#ff3b30",
  },
  logoutBtnText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 12,
  },
  msgBox: {
    padding: 12,
    marginVertical: 6,
    borderRadius: 12,
    maxWidth: "85%",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  myMsg: {
    backgroundColor: "#007AFF",
    alignSelf: "flex-end",
  },
  otherMsg: {
    backgroundColor: "#e5e5ea",
    alignSelf: "flex-start",
  },
  sender: {
    fontWeight: "600",
    marginBottom: 4,
    fontSize: 11,
    color: "#666",
  },
  messageText: {
    fontSize: 15,
    color: "#000",
    marginBottom: 4,
  },
  messageTime: {
    fontSize: 11,
    color: "#999",
    marginTop: 4,
  },
  inputRow: {
    flexDirection: "row",
    padding: 12,
    borderTopWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fff",
    alignItems: "flex-end",
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd",
    padding: 12,
    borderRadius: 8,
    color: "#000",
    fontSize: 14,
    backgroundColor: "#fafafa",
    maxHeight: 100,
  },
  actionButtons: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: 8,
    gap: 8,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#f0f0f0",
    justifyContent: "center",
    alignItems: "center",
  },
  iconBtnDisabled: {
    opacity: 0.5,
  },
  iconBtnText: {
    fontSize: 20,
  },
  sendBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#007AFF",
    justifyContent: "center",
    alignItems: "center",
    minHeight: 44,
  },
  sendBtnDisabled: {
    backgroundColor: "#ccc",
  },
  sendBtnText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 14,
  },
  image: {
    marginTop: 6,
    width: 200,
    height: 200,
    borderRadius: 8,
  },
});
