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

  it("uses light tokens by default", async () => {
    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByText(`light:${lightColors.background}`)).toBeTruthy();
  });

  it("follows a dark device appearance", async () => {
    jest.spyOn(RN, "useColorScheme").mockReturnValue("dark");
    await render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByText(`dark:${darkColors.background}`)).toBeTruthy();
  });
});
