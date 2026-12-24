import { fireEvent, render, screen } from "@testing-library/react-native";
import App, { LEGAL_NOTICE } from "../App";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>(
    "react-native-safe-area-context/jest/mock",
  );
  return mock.default;
});

describe("App shell", () => {
  it("opens on Documents with three tabs", async () => {
    await render(<App />);
    expect(screen.getByRole("header", { name: "Documents" })).toBeTruthy();
    for (const name of ["Documents", "Reminders", "Settings"]) {
      expect(screen.getByRole("button", { name: new RegExp(name) })).toBeTruthy();
    }
  });

  it("switches between the tabs", async () => {
    await render(<App />);
    await fireEvent.press(screen.getByRole("button", { name: /Reminders/ }));
    expect(screen.getByRole("header", { name: "Reminders" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Settings/ }));
    expect(screen.getByRole("header", { name: "Settings" })).toBeTruthy();
  });

  it("shows the legal-information notice on the active tab", async () => {
    await render(<App />);
    expect(screen.getByText(LEGAL_NOTICE)).toBeTruthy();
  });
});
