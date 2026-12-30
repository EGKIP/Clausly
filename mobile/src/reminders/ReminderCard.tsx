import { Pressable, Text, View } from "react-native";
import { formatDayCount, formatEndDate } from "../documents/format";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";
import { Button } from "./Button";
import { isPast, todayUtc, toPickerDate } from "./dates";
import type { ReminderItem } from "./types";

export const PAST_HINT = "This date has already passed. Edit it to a future date to approve.";

type Props = {
  item: ReminderItem;
  pending: boolean;
  canEdit: boolean;
  onApprove: () => void;
  onEdit: () => void;
  onIgnore: () => void;
  onOpenDocument: (id: string) => void;
};

export function ReminderCard({ item, pending, canEdit, onApprove, onEdit, onIgnore, onOpenDocument }: Props) {
  const { colors } = useTheme();
  const { documentId } = item;
  const sent = item.status === "sent";
  const past = !sent && isPast(item.fireOn);
  const when = [formatEndDate(item.fireOn), sent ? null : formatDayCount(item.fireOn, toPickerDate(todayUtc()))]
    .filter(Boolean)
    .join(" · ");
  const caption = { ...typography.caption, color: colors.muted };

  return (
    <View
      style={{
        padding: spacing.lg,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.md,
        gap: spacing.sm,
      }}
    >
      <Text style={caption}>{item.type}</Text>
      <Text style={{ ...typography.heading, color: colors.foreground }}>{item.title}</Text>
      <Text style={{ ...typography.body, color: past ? colors.coralInk : colors.foreground }}>{when}</Text>
      {item.description && item.description !== item.title ? (
        <Text style={{ ...typography.body, color: colors.muted }}>{item.description}</Text>
      ) : null}
      {past && item.status === "suggested" ? (
        <Text style={{ ...typography.body, color: colors.coralInk }}>{PAST_HINT}</Text>
      ) : null}
      {documentId ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open contract ${item.documentTitle}`}
          onPress={() => onOpenDocument(documentId)}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={{ ...typography.body, color: colors.accent }}>{item.documentTitle}</Text>
        </Pressable>
      ) : (
        <Text style={caption}>{item.documentTitle}</Text>
      )}
      {canEdit && !sent ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {item.status === "suggested" ? (
            <Button
              primary
              label="Approve"
              accessibilityLabel={`Approve ${item.title}`}
              disabled={pending || past}
              onPress={onApprove}
            />
          ) : null}
          <Button label="Edit" accessibilityLabel={`Edit ${item.title}`} disabled={pending} onPress={onEdit} />
          {item.status === "suggested" ? (
            <Button label="Ignore" accessibilityLabel={`Ignore ${item.title}`} disabled={pending} onPress={onIgnore} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
