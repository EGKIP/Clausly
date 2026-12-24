import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegalNotice } from "../components/LegalNotice";
import { DocumentRow } from "../documents/DocumentRow";
import { DocumentDetailScreen } from "./DocumentDetailScreen";
import { useDocuments } from "../documents/useDocuments";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const EMPTY_MESSAGE = "No contracts yet. Contracts you upload will appear here.";
export const ERROR_MESSAGE = "Couldn't load your contracts. Check your connection and try again.";
export const STALE_MESSAGE = "Showing your saved list. Couldn't refresh just now.";

export function DocumentsScreen() {
  // A stack navigator would add a dependency for one level of depth; the tab keeps
  // the open document in state and the detail screen supplies its own back button.
  const [openId, setOpenId] = useState<string | null>(null);
  if (openId) return <DocumentDetailScreen id={openId} onBack={() => setOpenId(null)} />;
  return <DocumentsList onOpen={setOpenId} />;
}

function DocumentsList({ onOpen }: { onOpen: (id: string) => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const view = useDocuments();

  const content = {
    flexGrow: 1,
    padding: spacing.lg,
    paddingTop: insets.top + spacing.lg,
    gap: spacing.md,
  } as const;

  const header = (
    <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
      Documents
    </Text>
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
      renderItem={({ item }) => <DocumentRow item={item} onPress={() => onOpen(item.id)} />}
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
