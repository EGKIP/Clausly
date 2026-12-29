import { useState } from "react";
import { Modal, ScrollView, Text, TextInput, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import type { ReminderPatch } from "@clausly/shared";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { Button } from "./Button";
import { fromPickerDate, isPast, todayUtc, toPickerDate } from "./dates";
import type { ReminderItem } from "./types";
import type { ActionResult } from "./useReminders";

export const TITLE_REQUIRED = "Add a title before saving.";
export const DATE_MOVED = "The original date has passed, so this will move to the date shown.";

type Props = {
  item: ReminderItem;
  onClose: () => void;
  onSave: (patch: Pick<ReminderPatch, "title" | "description" | "fire_on">) => ActionResult;
};

// The web's time field is left out: reminders are sent once a day, so a time has no effect.
export function ReminderEditor({ item, onClose, onSave }: Props) {
  const { scheme, colors } = useTheme();
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);
  // The picker cannot show a day before its minimum, so a passed date starts at today:
  // what is on screen is always what gets saved.
  const passed = isPast(item.fireOn);
  const [fireOn, setFireOn] = useState(passed ? todayUtc() : item.fireOn);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const nextTitle = title.trim();
    if (!nextTitle) return setError(TITLE_REQUIRED);
    const patch = {
      ...(nextTitle !== item.title ? { title: nextTitle } : {}),
      ...(description.trim() !== item.description ? { description: description.trim() } : {}),
      ...(fireOn !== item.fireOn ? { fire_on: fireOn } : {}),
    };
    if (Object.keys(patch).length === 0) return onClose();
    setSaving(true);
    setError(null);
    const failure = await onSave(patch);
    if (!failure) return onClose();
    setSaving(false);
    setError(failure);
  }

  const label = { ...typography.body, color: colors.muted };
  const input = {
    ...typography.body,
    color: colors.foreground,
    minHeight: 48,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.sm,
  } as const;

  return (
    <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={saving ? undefined : onClose}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}
      >
        <Text accessibilityRole="header" style={{ ...typography.heading, color: colors.foreground }}>
          Edit reminder
        </Text>
        <Text style={label}>Title</Text>
        <TextInput
          accessibilityLabel="Title"
          value={title}
          onChangeText={setTitle}
          editable={!saving}
          maxLength={120}
          style={input}
        />
        <Text style={label}>Description</Text>
        <TextInput
          accessibilityLabel="Description"
          value={description}
          onChangeText={setDescription}
          editable={!saving}
          maxLength={500}
          multiline
          style={{ ...input, minHeight: 96, textAlignVertical: "top" }}
        />
        <Text style={label}>Reminder date</Text>
        {passed ? <Text style={{ ...typography.body, color: colors.coralInk }}>{DATE_MOVED}</Text> : null}
        <DateTimePicker
          testID="reminder-date"
          accessibilityLabel="Reminder date"
          mode="date"
          display="inline"
          themeVariant={scheme}
          accentColor={colors.accent}
          minimumDate={toPickerDate(todayUtc())}
          disabled={saving}
          value={toPickerDate(fireOn)}
          onValueChange={(_event, date) => setFireOn(fromPickerDate(date))}
        />
        {error ? (
          <Text accessibilityRole="alert" style={{ ...typography.body, color: colors.coralInk }}>
            {error}
          </Text>
        ) : null}
        <View style={{ gap: spacing.sm }}>
          <Button primary label={saving ? "Saving" : "Save"} disabled={saving} onPress={() => void save()} />
          <Button label="Cancel" disabled={saving} onPress={onClose} />
        </View>
      </ScrollView>
    </Modal>
  );
}
