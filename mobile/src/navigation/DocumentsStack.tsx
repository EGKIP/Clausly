import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { DocumentDetailScreen } from "../screens/DocumentDetailScreen";
import { DocumentsScreen } from "../screens/DocumentsScreen";
import { useTheme } from "../theme/ThemeProvider";

export type DocumentsStackParams = {
  DocumentsList: undefined;
  DocumentDetail: { id: string };
};

const Stack = createNativeStackNavigator<DocumentsStackParams>();

export function DocumentsStack() {
  const { colors } = useTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        headerTintColor: colors.accent,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="DocumentsList" component={DocumentsScreen} options={{ headerShown: false, title: "Documents" }} />
      {/* The contract's own title is the heading inside the screen. */}
      <Stack.Screen name="DocumentDetail" component={DocumentDetailScreen} options={{ title: "" }} />
    </Stack.Navigator>
  );
}
