import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { LegalNotice } from "../components/LegalNotice";
import { ClauseCard } from "../documents/ClauseCard";
import type { DocumentDetail } from "../documents/detail";
import { FAILURE_NEXT_STEP, failureCopy } from "../documents/failure";
import { formatDayCount, formatEndDate, TYPE_LABELS } from "../documents/format";
import { StatusBadge } from "../documents/StatusBadge";
import { useDocument } from "../documents/useDocument";
import type { DocumentsStackParams } from "../navigation/DocumentsStack";
import { radii, spacing, typography } from "../theme/tokens";
import { useTheme } from "../theme/ThemeProvider";

export const DETAIL_ERROR = "Couldn't load this contract. Check your connection and try again.";
export const DETAIL_MISSING = "This contract is no longer available. It may have been deleted.";
export const DETAIL_STALE = "Couldn't refresh just now. Showing what was loaded earlier.";
export const DETAIL_ANALYZING =
  "Clausly is extracting clauses, dates, and risks. This usually takes a few seconds. Pull down to check again.";
export const DETAIL_DISCLAIMER =
  "Clausly's analysis is an aid, not legal advice. Always read clauses we flag as High risk in full. For specific legal questions, consult a licensed attorney in the document's jurisdiction.";

function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        gap: spacing.md,
        padding: spacing.lg,
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: radii.md,
      }}
    >
      {children}
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: spacing.md, marginTop: spacing.md }}>
      <Text accessibilityRole="header" style={{ ...typography.heading, color: colors.foreground }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Analysis({ document }: { document: DocumentDetail }) {
  const { colors } = useTheme();
  const body = { ...typography.body, color: colors.foreground };
  const muted = { ...typography.body, color: colors.muted };
  const dates = [
    { label: "Effective", value: document.effectiveDate },
    { label: "Notice deadline", value: document.noticeBy },
    { label: "Ends", value: document.endDate },
  ].flatMap(({ label, value }) => {
    const formatted = formatEndDate(value);
    return value && formatted ? [{ label, formatted, count: formatDayCount(value) }] : [];
  });

  return (
    <>
      <Section title="Summary">
        <Card>
          <Text style={document.summary ? body : muted}>
            {document.summary ?? "No summary is available for this contract."}
          </Text>
          {document.tags.length > 0 ? (
            <Text style={{ ...typography.caption, color: colors.muted }}>{document.tags.join(" · ")}</Text>
          ) : null}
        </Card>
      </Section>
      <Section title="Dates">
        <Card>
          {dates.length === 0 ? <Text style={muted}>No key dates were found.</Text> : null}
          {dates.map(({ label, formatted, count }) => (
            <View
              key={label}
              accessible
              accessibilityLabel={`${label}, ${formatted}, ${count}`}
              style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.md }}
            >
              <View style={{ flexShrink: 1 }}>
                <Text style={{ ...body, fontWeight: "600" }}>{label}</Text>
                <Text style={muted}>{formatted}</Text>
              </View>
              <Text style={muted}>{count}</Text>
            </View>
          ))}
        </Card>
      </Section>
      <Section title="Clauses">
        {document.clauses.length === 0 ? (
          <Card>
            <Text style={muted}>
              No clauses were extracted from this document. Read the original in full before relying on it.
            </Text>
          </Card>
        ) : null}
        {document.clauses.map((clause) => (
          <ClauseCard key={clause.id} clause={clause} />
        ))}
      </Section>
    </>
  );
}

export function DocumentDetailScreen({ route }: NativeStackScreenProps<DocumentsStackParams, "DocumentDetail">) {
  const { colors } = useTheme();
  const view = useDocument(route.params.id);
  const muted = { ...typography.body, color: colors.muted };

  let content: ReactNode;
  if (view.kind === "loading") {
    content = <ActivityIndicator accessibilityLabel="Loading contract" color={colors.accent} />;
  } else if (view.kind === "missing") {
    content = (
      <Card>
        <Text style={muted}>{DETAIL_MISSING}</Text>
      </Card>
    );
  } else if (view.kind === "error") {
    content = (
      <>
        <Card>
          <Text accessibilityRole="alert" style={{ ...typography.body, color: colors.coralInk }}>
            {DETAIL_ERROR}
          </Text>
        </Card>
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
      </>
    );
  } else {
    const { document } = view;
    const facts = [
      document.party,
      TYPE_LABELS[document.documentType],
      document.jurisdiction,
      document.pageCount ? `${document.pageCount} ${document.pageCount === 1 ? "page" : "pages"}` : null,
      document.monthlyValue ? `$${document.monthlyValue.toLocaleString("en-US")} / mo` : null,
    ].filter(Boolean);
    const failure = failureCopy(document.failureCategory);
    content = (
      <>
        <StatusBadge status={document.status} risk={document.riskLevel} />
        <Text accessibilityRole="header" style={{ ...typography.title, color: colors.foreground }}>
          {document.title}
        </Text>
        <Text style={muted}>{facts.join(" · ")}</Text>
        {view.stale ? (
          <Card>
            <Text style={muted}>{DETAIL_STALE}</Text>
          </Card>
        ) : null}
        {document.status === "ready" ? (
          <Analysis document={document} />
        ) : document.status === "failed" ? (
          <Card>
            <Text accessibilityRole="header" style={{ ...typography.heading, color: colors.coralInk }}>
              {failure.title}
            </Text>
            <Text style={{ ...typography.body, color: colors.foreground }}>{failure.message}</Text>
            <Text style={muted}>{FAILURE_NEXT_STEP}</Text>
          </Card>
        ) : (
          <Card>
            <Text accessibilityRole="header" style={{ ...typography.heading, color: colors.foreground }}>
              Reading your contract
            </Text>
            <Text style={muted}>{DETAIL_ANALYZING}</Text>
          </Card>
        )}
      </>
    );
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ flexGrow: 1, padding: spacing.lg, gap: spacing.md }}
      refreshControl={
        view.kind === "detail" ? (
          <RefreshControl refreshing={view.refreshing} onRefresh={view.refresh} tintColor={colors.accent} />
        ) : undefined
      }
    >
      {content}
      <Text style={{ ...typography.caption, color: colors.muted, marginTop: spacing.xl }}>
        {DETAIL_DISCLAIMER}
      </Text>
      <LegalNotice />
    </ScrollView>
  );
}
