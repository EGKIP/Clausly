import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthProvider";
import { useSerifFont } from "../brand/fonts";
import { Logomark } from "../brand/Logomark";
import { TrustQuotes } from "../brand/TrustQuotes";
import { LegalNotice } from "../components/LegalNotice";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const EXPIRED_MESSAGE = "Your session has ended. Please sign in again.";
export const NOT_CONFIGURED_MESSAGE =
  "Sign-in isn't configured in this build. Set the Supabase variables in mobile/.env.local.";

export function SignInScreen({ configured = true }: { configured?: boolean }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { signIn, sessionExpired } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const serif = useSerifFont();

  const canSubmit = configured && !submitting && email.trim().length > 0 && password.length > 0;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    const result = await signIn(email, password);
    // On success the provider swaps this screen out; only failures stay here.
    if (!result.ok) {
      setError(result.message);
      setSubmitting(false);
    }
  }

  const input = {
    ...typography.body,
    color: colors.foreground,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  };

  const notice = !configured ? NOT_CONFIGURED_MESSAGE : error ?? (sessionExpired ? EXPIRED_MESSAGE : null);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          padding: spacing.lg,
          paddingTop: insets.top + spacing.xl,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Logomark size={32} />
          <Text style={{ fontFamily: serif, fontSize: 22, color: colors.foreground }}>Clausly</Text>
        </View>
        {/* The one moving thing on the screen: a quote that rolls up. It takes the
            free space so the form stays anchored at the bottom. */}
        <View style={{ flexGrow: 1, justifyContent: "center", paddingVertical: spacing.xxl }}>
          <TrustQuotes serif={serif} />
        </View>
        <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
          Sign in
        </Text>

        <View style={{ marginTop: spacing.lg, gap: spacing.md }}>
          <TextInput
            accessibilityLabel="Email"
            placeholder="Email"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="username"
            value={email}
            onChangeText={setEmail}
            editable={!submitting}
            style={input}
          />
          <TextInput
            accessibilityLabel="Password"
            placeholder="Password"
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoComplete="current-password"
            autoCorrect={false}
            secureTextEntry
            textContentType="password"
            value={password}
            onChangeText={setPassword}
            editable={!submitting}
            onSubmitEditing={submit}
            returnKeyType="go"
            style={input}
          />
        </View>

        {notice ? (
          <Text
            accessibilityRole="alert"
            style={{ ...typography.body, color: colors.coralInk, marginTop: spacing.md }}
          >
            {notice}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in"
          accessibilityState={{ disabled: !canSubmit, busy: submitting }}
          disabled={!canSubmit}
          onPress={submit}
          style={{
            marginTop: spacing.lg,
            minHeight: 48,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: radii.md,
            backgroundColor: colors.accent,
            opacity: canSubmit ? 1 : 0.5,
          }}
        >
          {submitting ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <Text style={{ ...typography.heading, color: colors.background }}>Sign in</Text>
          )}
        </Pressable>

        <LegalNotice />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
