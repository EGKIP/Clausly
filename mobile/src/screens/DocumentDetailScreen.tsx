import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LegalNotice } from "../components/LegalNotice";
import { FAILURE_COPY, type ClauseItem, type DocumentDetail } from "../documents/detail";
import { useBadge } from "../documents/DocumentRow";
import { formatEndDate, RISK_LABELS, TYPE_LABELS } from "../documents/format";
import { useDocumentDetail } from "../documents/useDocumentDetail";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const DETAIL_ERROR = "Couldn't load this contract. Check your connection and try again.";
export const DETAIL_NOT_FOUND = "This contract isn't available. It may have been deleted.";
export const ANALYZING_MESSAGE = "We're still reading this contract. Check back in a moment.";
export const NO_CLAUSES_MESSAGE = "No clauses were found in this contract.";

export function DocumentDetailScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const view = useDocumentDetail(id);

  const card = {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    gap: spacing.xs,
  } as const;
  const h2 = { ...typography.heading, color: colors.foreground } as const;
  const body = { ...typography.body, color: colors.foreground } as const;
  const muted = { ...typography.body, color: colors.muted } as const;

  const back = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back to documents"
      onPress={onBack}
      hitSlop={8}
      style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}
    >
      <Text style={{ ...typography.body, color: colors.accent }}>‹ Documents</Text>
    </Pressable>
  );

  const frame = (children: React.ReactNode) => (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.sm, gap: spacing.md }}
    >
      {back}
      {children}
      <LegalNotice />
    </ScrollView>
  );

  if (view.kind === "loading") {
    return frame(<ActivityIndicator accessibilityLabel="Loading contract" color={colors.accent} />);
  }
  if (view.kind === "error") {
    return frame(
      <>
        <View style={card}>
          <Text accessibilityRole="alert" style={{ ...typography.body, color: colors.coralInk }}>
            {DETAIL_ERROR}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Try again"
          onPress={view.retry}
          style={{ minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.md, backgroundColor: colors.accent }}
        >
          <Text style={{ ...typography.heading, color: colors.background }}>Try again</Text>
        </Pressable>
      </>,
    );
  }
  if (view.kind === "notFound") {
    return frame(
      <View style={card}>
        <Text style={muted}>{DETAIL_NOT_FOUND}</Text>
      </View>,
    );
  }

  const d = view.detail;
  return <Ready d={d} frame={frame} card={card} h2={h2} body={body} muted={muted} />;
}

type Styles = {
  card: object;
  h2: object;
  body: object;
  muted: object;
};

function Ready({
  d,
  frame,
  card,
  h2,
  body,
  muted,
}: Styles & {
  d: DocumentDetail;
  frame: (c: React.ReactNode) => React.ReactElement;
}) {
  const { colors } = useTheme();
  const badge = useBadge(d);
  const meta = [d.party, TYPE_LABELS[d.documentType], d.pageCount > 0 ? `${d.pageCount} pages` : null]
    .filter(Boolean)
    .join(" · ");

  const header = (
    <View style={{ gap: spacing.xs }}>
      <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
        {d.title}
      </Text>
      {meta ? <Text style={muted}>{meta}</Text> : null}
      <View
        style={{
          alignSelf: "flex-start",
          marginTop: spacing.xs,
          backgroundColor: badge.background,
          borderRadius: radii.xl,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
        }}
      >
        <Text style={{ ...typography.caption, fontWeight: "600", color: badge.color }}>{badge.label}</Text>
      </View>
    </View>
  );

  if (d.status === "pending" || d.status === "analyzing") {
    return frame(
      <>
        {header}
        <View style={card}>
          <Text style={muted}>{ANALYZING_MESSAGE}</Text>
        </View>
      </>,
    );
  }

  if (d.status === "failed") {
    const copy = FAILURE_COPY[d.failureCategory ?? "unknown"] ?? FAILURE_COPY.unknown;
    return frame(
      <>
        {header}
        <View style={card}>
          <Text accessibilityRole="alert" style={{ ...typography.heading, color: colors.coralInk }}>
            {copy.title}
          </Text>
          <Text style={muted}>{copy.message}</Text>
        </View>
      </>,
    );
  }

  return frame(
    <>
      {header}
      {d.summary ? (
        <View style={card}>
          <Text accessibilityRole="header" style={h2}>Summary</Text>
          <Text style={body}>{d.summary}</Text>
        </View>
      ) : null}

      {d.dates.length > 0 || d.endDate ? (
        <View style={card}>
          <Text accessibilityRole="header" style={h2}>Key dates</Text>
          {d.dates.map((date) => (
            <View key={date.id} accessible accessibilityLabel={`${date.label}, ${formatEndDate(date.dateValue)}`}>
              <Text style={body}>{date.label}</Text>
              <Text style={muted}>{formatEndDate(date.dateValue)}</Text>
            </View>
          ))}
          {d.dates.length === 0 && d.endDate ? (
            <View accessible accessibilityLabel={`Ends, ${formatEndDate(d.endDate)}`}>
              <Text style={body}>Ends</Text>
              <Text style={muted}>{formatEndDate(d.endDate)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Text accessibilityRole="header" style={h2}>Clauses</Text>
      {d.clauses.length === 0 ? (
        <View style={card}>
          <Text style={muted}>{NO_CLAUSES_MESSAGE}</Text>
        </View>
      ) : (
        d.clauses.map((clause) => <ClauseCard key={clause.id} clause={clause} card={card} body={body} muted={muted} />)
      )}
    </>,
  );
}

function ClauseCard({
  clause,
  card,
  body,
  muted,
}: { clause: ClauseItem } & Pick<Styles, "card" | "body" | "muted">) {
  const { colors } = useTheme();
  const badge = useBadge({ status: "ready", riskLevel: clause.riskLevel });
  return (
    <View
      accessible
      accessibilityLabel={`${clause.title}, ${RISK_LABELS[clause.riskLevel]}, page ${clause.pageNumber}. ${clause.plainEnglish}`}
      style={card}
    >
      <Text style={{ ...typography.heading, color: colors.foreground }}>{clause.title}</Text>
      <Text style={{ ...typography.caption, color: badge.color }}>
        {RISK_LABELS[clause.riskLevel]} · {clause.category} · Page {clause.pageNumber}
      </Text>
      {clause.plainEnglish ? <Text style={body}>{clause.plainEnglish}</Text> : null}
      {clause.whyItMatters ? <Text style={muted}>Why it matters: {clause.whyItMatters}</Text> : null}
      {clause.sourceQuote ? (
        <Text style={{ ...muted, fontStyle: "italic", marginTop: spacing.xs }}>“{clause.sourceQuote}”</Text>
      ) : null}
    </View>
  );
}
