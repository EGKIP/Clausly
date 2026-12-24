import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { StatusBar } from "expo-status-bar";
import { darkColors, lightColors, type ColorTokens } from "./tokens";

export type Scheme = "light" | "dark";
export type Theme = { scheme: Scheme; colors: ColorTokens };

// Dark is the default for now, regardless of the device appearance. Pass
// `scheme="system"` (or change this) to follow the device again.
export const DEFAULT_SCHEME: Scheme | "system" = "dark";

const ThemeContext = createContext<Theme>({ scheme: "dark", colors: darkColors });

export function ThemeProvider({
  children,
  scheme: requested = DEFAULT_SCHEME,
}: {
  children: ReactNode;
  scheme?: Scheme | "system";
}) {
  const device = useColorScheme() === "dark" ? "dark" : "light";
  const scheme: Scheme = requested === "system" ? device : requested;
  const value = useMemo<Theme>(
    () => ({ scheme, colors: scheme === "dark" ? darkColors : lightColors }),
    [scheme],
  );
  return (
    <ThemeContext.Provider value={value}>
      {children}
      {/* Light status-bar content on dark, dark on light, whatever the device says. */}
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
