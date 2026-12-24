import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegalNotice } from "../components/LegalNotice";
import { DocumentRow } from "../documents/DocumentRow";
import { useDocuments } from "../documents/useDocuments";
import { useUpload } from "../upload/useUpload";
import type { DocumentsStackParams } from "../navigation/DocumentsStack";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const EMPTY_MESSAGE = "No contracts yet. Contracts you upload will appear here.";
export const ERROR_MESSAGE = "Couldn't load your contracts. Check your connection and try again.";
export const STALE_MESSAGE = "Showing your saved list. Couldn't refresh just now.";

export function DocumentsScreen({ navigation }: NativeStackScreenProps<DocumentsStackParams, "DocumentsList">) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const view = useDocuments();
  const upload = useUpload();

  const content = {
    flexGrow: 1,
    padding: spacing.lg,
    paddingTop: insets.top + spacing.lg,
    gap: spacing.md,
  } as const;

  const busy = upload.state.kind === "uploading";
  const header = (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
          Documents
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Upload a contract"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => void upload.start()}
          style={{
            minHeight: 44,
            paddingHorizontal: spacing.lg,
            justifyContent: "center",
            borderRadius: radii.md,
            backgroundColor: colors.accent,
            opacity: busy ? 0.5 : 1,
          }}
        >
          <Text style={{ ...typography.body, fontWeight: "600", color: colors.background }}>Upload</Text>
        </Pressable>
      </View>
      <UploadStatus state={upload.state} onDismiss={upload.dismiss} />
    </View>
  );

  const message = (text: string, tone: "muted" | "error" = "muted") => (
    <View
      style={{
        padding: spacing.lg,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.md,
      }}
    >
      <Text
        accessibilityRole={tone === "error" ? "alert" : undefined}
        style={{ ...typography.body, color: tone === "error" ? colors.coralInk : colors.muted }}
      >
        {text}
      </Text>
    </View>
  );

  if (view.kind === "loading") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={content}>
          {header}
          <ActivityIndicator accessibilityLabel="Loading documents" color={colors.accent} />
          <LegalNotice />
        </View>
      </View>
    );
  }

  if (view.kind === "error") {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={content}>
          {header}
          {message(ERROR_MESSAGE, "error")}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try again"
            onPress={view.retry}
            style={{
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: radii.md,
              backgroundColor: colors.accent,
            }}
          >
            <Text style={{ ...typography.heading, color: colors.background }}>Try again</Text>
          </Pressable>
          <LegalNotice />
        </View>
      </View>
    );
  }

  const refreshControl = (
    <RefreshControl refreshing={view.refreshing} onRefresh={view.refresh} tintColor={colors.accent} />
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={content}
      refreshControl={refreshControl}
      data={view.kind === "list" ? view.items : []}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <DocumentRow item={item} onPress={() => navigation.navigate("DocumentDetail", { id: item.id })} />
      )}
      ListHeaderComponent={
        <View style={{ gap: spacing.md }}>
          {header}
          {view.kind === "list" && view.stale ? message(STALE_MESSAGE) : null}
          {view.kind === "empty" ? message(EMPTY_MESSAGE) : null}
        </View>
      }
      ListFooterComponent={<LegalNotice />}
    />
  );
}

export const UPLOAD_DONE_MESSAGE = "Uploaded. We're analyzing it now; it will appear below.";

function UploadStatus({ state, onDismiss }: { state: ReturnType<typeof useUpload>["state"]; onDismiss: () => void }) {
  const { colors } = useTheme();
  if (state.kind === "idle") return null;
  const box = {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    gap: spacing.xs,
  } as const;
  if (state.kind === "uploading") {
    const percent = Math.round(state.progress * 100);
    return (
      <View style={box} accessible accessibilityLabel={`Uploading ${state.name}, ${percent} percent`}>
        <Text style={{ ...typography.body, color: colors.foreground }} numberOfLines={1}>
          Uploading {state.name}
        </Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: "hidden" }}>
          <View style={{ height: 6, width: `${percent}%`, backgroundColor: colors.accent }} />
        </View>
        <Text style={{ ...typography.caption, color: colors.muted }}>{percent}%</Text>
      </View>
    );
  }
  const failed = state.kind === "error";
  return (
    <View style={box}>
      <Text
        accessibilityRole={failed ? "alert" : undefined}
        style={{ ...typography.body, color: failed ? colors.coralInk : colors.foreground }}
      >
        {failed ? state.message : UPLOAD_DONE_MESSAGE}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onDismiss} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ ...typography.body, color: colors.accent }}>Dismiss</Text>
      </Pressable>
    </View>
  );
}
