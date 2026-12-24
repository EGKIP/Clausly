import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RootTabs } from "./src/navigation/RootTabs";
import { ThemeProvider } from "./src/theme/ThemeProvider";

export { LEGAL_NOTICE } from "./src/components/LegalNotice";

// S08: design tokens + Documents / Reminders / Settings tab shell. Sign-in (S09)
// and live data (S11+) are intentionally absent.
export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootTabs />
        <StatusBar style="auto" />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
