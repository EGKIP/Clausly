import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { useLiveDocumentStatus } from "../documents/LiveStatusProvider";
import { DocumentsStack } from "./DocumentsStack";
import { RemindersScreen } from "../screens/RemindersScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { useTheme } from "../theme/ThemeProvider";

const Tab = createBottomTabNavigator();

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const ICONS: Record<string, { focused: IconName; idle: IconName }> = {
  Documents: { focused: "document-text", idle: "document-text-outline" },
  Reminders: { focused: "notifications", idle: "notifications-outline" },
  Settings: { focused: "settings", idle: "settings-outline" },
};

export function RootTabs() {
  useLiveDocumentStatus();
  const { scheme, colors } = useTheme();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.surface,
      text: colors.foreground,
      border: colors.border,
      notification: colors.coral,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.muted,
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons
              name={ICONS[route.name][focused ? "focused" : "idle"]}
              size={size}
              color={color}
            />
          ),
        })}
      >
        <Tab.Screen name="Documents" component={DocumentsStack} />
        <Tab.Screen name="Reminders" component={RemindersScreen} />
        <Tab.Screen name="Settings" component={SettingsScreen} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
