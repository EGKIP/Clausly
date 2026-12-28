import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createApiClient, type ProfilePatch } from "@clausly/shared";
import { useAuth } from "../auth/AuthProvider";
import { LegalNotice } from "../components/LegalNotice";
import app from "../../app.json";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export function SettingsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { session, signOut, getAccessToken } = useAuth();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [nameEdit, setNameEdit] = useState<string | null>(null);
  const [emailEdit, setEmailEdit] = useState<boolean | null>(null);
  const api = useMemo(() => {
    const baseUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
    if (!baseUrl || !/^https:\/\/[^/?#@\s]+\/?$/i.test(baseUrl)) return null;
    return createApiClient({ baseUrl, client: { platform: "ios", version: app.expo.version }, getAccessToken });
  }, [getAccessToken]);
  const userId = session?.user.id;
  const key = ["profile", userId];
  const profile = useQuery({
    queryKey: key,
    enabled: Boolean(api && userId),
    queryFn: async () => {
      if (!api) throw new Error("Settings unavailable.");
      if (!(await getAccessToken())) throw new Error("Sign in again.");
      const value = await api.getProfile();
      if (value.mockMode || value.email.toLowerCase() !== session?.user.email?.toLowerCase()) {
        throw new Error("Settings profile mismatch.");
      }
      return value;
    },
  });
  const save = useMutation({
    mutationFn: async (patch: ProfilePatch) => {
      if (!api || !(await getAccessToken())) throw new Error("Settings unavailable.");
      return api.updateProfile(patch);
    },
    onSuccess(value) {
      queryClient.setQueryData(key, value);
      setNameEdit(null);
      setEmailEdit(null);
    },
  });
  const data = profile.data;
  const name = nameEdit ?? data?.displayName ?? "";
  const reminderEmail = emailEdit ?? data?.notificationPreferences.email ?? false;
  const busy = save.isPending || signingOut;
  const changed = Boolean(data && (name.trim() !== data.displayName || reminderEmail !== data.notificationPreferences.email));
  const saveDisabled = busy || !changed || !name.trim();

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await signOut();
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  const body = { ...typography.body, color: colors.foreground };
  const muted = { ...typography.body, color: colors.muted };
  const heading = { ...typography.heading, color: colors.foreground };
  function button(label: string, action: () => void, disabled = false) {
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={action}
        style={{ minHeight: 48, alignItems: "center", justifyContent: "center", padding: spacing.sm, borderRadius: radii.sm,
          borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surface, opacity: disabled ? 0.5 : 1 }}>
        <Text style={body}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: spacing.xl, paddingTop: insets.top + spacing.xl, gap: spacing.xl }}>
      <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>Settings</Text>
      <View style={{ gap: spacing.sm }}>
        <Text accessibilityRole="header" style={heading}>Account</Text>
        {session?.user.email && <Text style={muted}>{session.user.email}</Text>}
        {!api && <Text style={muted}>Profile editing is unavailable in this build.</Text>}
        {api && profile.isPending && <ActivityIndicator accessibilityLabel="Loading profile" color={colors.accent} />}
        {profile.isError && !data && <>
          <Text accessibilityRole="alert" style={body}>Could not load your profile.</Text>
          {button("Try again", () => void profile.refetch())}
        </>}
        {data && <>
          <Text style={body}>Display name</Text>
          <TextInput accessibilityLabel="Display name" value={name} onChangeText={setNameEdit} editable={!busy}
            maxLength={80} autoCapitalize="words" style={{ ...body, minHeight: 48, padding: spacing.md,
              borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.sm }} />
        </>}
      </View>
      {data && <View style={{ gap: spacing.md }}>
        <Text accessibilityRole="header" style={heading}>Notifications</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Text style={{ ...body, flex: 1 }}>Reminder emails</Text>
          <Switch accessibilityLabel="Reminder emails" value={reminderEmail} onValueChange={setEmailEdit} disabled={busy} />
        </View>
        {save.isError && <Text accessibilityRole="alert" style={body}>Could not save changes. Try again.</Text>}
        {save.isSuccess && !changed && <Text accessibilityLiveRegion="polite" style={muted}>Changes saved.</Text>}
        {button(save.isPending ? "Saving changes" : "Save changes", () => {
          save.mutate({
            ...(name.trim() !== data.displayName ? { displayName: name.trim() } : {}),
            ...(reminderEmail !== data.notificationPreferences.email ? { notification_preferences: { email: reminderEmail } } : {}),
          });
        }, saveDisabled)}
      </View>}
      {signOutError && <Text accessibilityRole="alert" style={body}>Could not sign out. Try again.</Text>}
      {button(signingOut ? "Signing out" : "Sign out", () => void handleSignOut(), busy)}
      <LegalNotice />
    </ScrollView>
  );
}
