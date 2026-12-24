import { render, screen } from "@testing-library/react-native";
import * as RN from "react-native";
import { ThemeProvider, useTheme } from "../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../src/theme/tokens";

function Probe() {
  const { scheme, colors } = useTheme();
  return <RN.Text>{`${scheme}:${colors.background}`}</RN.Text>;
}

describe("ThemeProvider", () => {
  afterEach(() => jest.restoreAllMocks());

  it("uses dark tokens by default, even on a light device", async () => {
    jest.spyOn(RN, "useColorScheme").mockReturnValue("light");
    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByText(`dark:${darkColors.background}`)).toBeTruthy();
  });

  it("can still force light", async () => {
    await render(<ThemeProvider scheme="light"><Probe /></ThemeProvider>);
    expect(screen.getByText(`light:${lightColors.background}`)).toBeTruthy();
  });

  it("follows the device appearance when asked to", async () => {
    jest.spyOn(RN, "useColorScheme").mockReturnValue("light");
    await render(<ThemeProvider scheme="system"><Probe /></ThemeProvider>);
    expect(screen.getByText(`light:${lightColors.background}`)).toBeTruthy();
    jest.spyOn(RN, "useColorScheme").mockReturnValue("dark");
    await render(<ThemeProvider scheme="system"><Probe /></ThemeProvider>);
    expect(screen.getAllByText(`dark:${darkColors.background}`).length).toBeGreaterThan(0);
  });
});
