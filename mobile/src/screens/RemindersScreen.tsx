import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { useFocusEffect, useNavigation, type NavigationProp, type NavigatorScreenParams } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegalNotice } from "../components/LegalNotice";
import type { DocumentsStackParams } from "../navigation/DocumentsStack";
import { Button } from "../reminders/Button";
import { ReminderCard } from "../reminders/ReminderCard";
import { ReminderEditor } from "../reminders/ReminderEditor";
import type { ReminderItem, ReminderStatus } from "../reminders/types";
import { useReminders, type ActionResult } from "../reminders/useReminders";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const LOAD_ERROR = "Couldn't load your reminders. Check your connection and try again.";
export const STALE_MESSAGE = "Couldn't refresh just now. This list may be out of date.";
export const READ_ONLY_MESSAGE = "Changing reminders isn't available in this build.";

const TABS: { id: ReminderStatus; label: string; about: string; empty: string }[] = [
  {
    id: "suggested",
    label: "Suggested",
    about: "Clausly noticed these. Nothing is sent unless you approve it.",
    empty: "No suggestions right now.",
  },
  {
    id: "approved",
    label: "Approved",
    about: "Clausly will email you on these dates.",
    empty: "No approved reminders yet. Approve a suggestion to add one.",
  },
  { id: "sent", label: "Sent", about: "Reminders Clausly has already emailed.", empty: "No reminders sent yet." },
];

export function RemindersScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<{ Documents: NavigatorScreenParams<DocumentsStackParams> }>>();
  const queryClient = useQueryClient();
  const reminders = useReminders();
  const [tab, setTab] = useState<ReminderStatus>("suggested");
  const [editing, setEditing] = useState<ReminderItem | null>(null);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);

  // Tabs stay mounted, so coming back re-reads: a finished analysis adds suggestions.
  useFocusEffect(
    useCallback(() => {
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
    }, [queryClient]),
  );

  async function act(action: ActionResult, done: string) {
    setNotice(null);
    const failure = await action;
    setNotice({ text: failure ?? done, failed: failure !== null });
  }

  // Ignoring cannot be undone, and the button sits right beside Edit.
  function confirmIgnore(item: ReminderItem) {
    Alert.alert("Ignore this reminder?", `"${item.title}" will be removed. You can't undo this.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Ignore",
        style: "destructive",
        onPress: () => void act(reminders.ignore(item.id), "Reminder ignored."),
      },
    ]);
  }

  const { items } = reminders;
  const current = TABS.find((entry) => entry.id === tab) ?? TABS[0];
  const shown = items?.filter((item) => item.status === tab) ?? [];
  const muted = { ...typography.body, color: colors.muted };
  const alert = { ...typography.body, color: colors.coralInk };

  const header = (
    <View style={{ gap: spacing.md }}>
      <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
        Reminders
      </Text>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        {TABS.map(({ id, label }) => {
          const selected = id === tab;
          const count = items?.filter((item) => item.status === id).length;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
              accessibilityState={{ selected }}
              onPress={() => {
                setTab(id);
                setNotice(null);
              }}
              style={{
                minHeight: 44,
                paddingHorizontal: spacing.md,
                justifyContent: "center",
                borderRadius: radii.sm,
                borderWidth: 1,
                borderColor: selected ? colors.borderStrong : colors.border,
                backgroundColor: selected ? colors.surface2 : colors.background,
              }}
            >
              <Text style={{ ...typography.body, color: selected ? colors.foreground : colors.muted }}>
                {count === undefined ? label : `${label} ${count}`}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={muted}>{current.about}</Text>
      {!reminders.canEdit ? <Text style={muted}>{READ_ONLY_MESSAGE}</Text> : null}
      {notice ? (
        <Text
          accessibilityRole={notice.failed ? "alert" : undefined}
          accessibilityLiveRegion="polite"
          style={notice.failed ? alert : { ...typography.body, color: colors.foreground }}
        >
          {notice.text}
        </Text>
      ) : null}
      {items === null && !reminders.failed ? (
        <ActivityIndicator accessibilityLabel="Loading reminders" color={colors.accent} />
      ) : null}
      {items === null && reminders.failed ? (
        <>
          <Text accessibilityRole="alert" style={alert}>
            {LOAD_ERROR}
          </Text>
          <Button primary label="Try again" onPress={reminders.refresh} />
        </>
      ) : null}
      {items !== null && reminders.failed ? <Text style={muted}>{STALE_MESSAGE}</Text> : null}
      {items !== null && shown.length === 0 ? <Text style={muted}>{current.empty}</Text> : null}
    </View>
  );

  return (
    <>
      <FlatList
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{
          flexGrow: 1,
          padding: spacing.lg,
          paddingTop: insets.top + spacing.lg,
          gap: spacing.md,
        }}
        refreshControl={
          <RefreshControl refreshing={reminders.refreshing} onRefresh={reminders.refresh} tintColor={colors.accent} />
        }
        data={shown}
        extraData={reminders.pendingIds}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ReminderCard
            item={item}
            pending={reminders.pendingIds.has(item.id)}
            canEdit={reminders.canEdit}
            onApprove={() => void act(reminders.approve(item.id), "Reminder approved.")}
            onIgnore={() => confirmIgnore(item)}
            onEdit={() => {
              setNotice(null);
              setEditing(item);
            }}
            onOpenDocument={(id) =>
              navigation.navigate("Documents", { screen: "DocumentDetail", params: { id }, initial: false })
            }
          />
        )}
        ListHeaderComponent={header}
        ListFooterComponent={<LegalNotice />}
      />
      {editing ? (
        <ReminderEditor
          key={editing.id}
          item={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => reminders.update(editing.id, patch)}
        />
      ) : null}
    </>
  );
}
