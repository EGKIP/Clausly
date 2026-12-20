import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";

// Placeholder shell for the S07 scaffold. Navigation and design tokens arrive
// in S08; sign-in in S09. The legal-information notice stays visible on every
// build, matching the web app.
export const LEGAL_NOTICE =
  "Clausly provides document organization and general contract information. Clausly is not a law firm and does not provide legal advice.";

export default function App() {
  return (
    <View style={styles.container}>
      <Text accessibilityRole="header" style={styles.title}>
        Clausly
      </Text>
      <Text style={styles.subtitle}>Contract intelligence and reminders.</Text>
      <Text style={styles.notice}>{LEGAL_NOTICE}</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: "600",
  },
  subtitle: {
    marginTop: 8,
    fontSize: 16,
  },
  notice: {
    marginTop: 24,
    fontSize: 12,
    textAlign: "center",
    color: "#555",
  },
});
