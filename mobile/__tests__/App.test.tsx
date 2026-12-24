import { act, fireEvent, render, screen } from "@testing-library/react-native";
import App, { LEGAL_NOTICE } from "../App";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>(
    "react-native-safe-area-context/jest/mock",
  );
  return mock.default;
});

async function renderSignedIn() {
  const fake = createFakeAuth(makeSession());
  await render(<App client={fake.client} />);
  await screen.findByRole("header", { name: "Documents" });
  return fake;
}

describe("signed-in tab shell", () => {
  it("opens on Documents with three tabs", async () => {
    await renderSignedIn();
    for (const name of ["Documents", "Reminders", "Settings"]) {
      expect(screen.getByRole("button", { name: new RegExp(name) })).toBeTruthy();
    }
  });

  it("switches between the tabs", async () => {
    await renderSignedIn();
    await fireEvent.press(screen.getByRole("button", { name: /Reminders/ }));
    expect(screen.getByRole("header", { name: "Reminders" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /Settings/ }));
    expect(screen.getByRole("header", { name: "Settings" })).toBeTruthy();
  });

  it("shows the legal-information notice on the active tab", async () => {
    await renderSignedIn();
    expect(screen.getByText(LEGAL_NOTICE)).toBeTruthy();
  });
});

describe("unconfigured build", () => {
  it("explains that sign-in is not configured and disables the button", async () => {
    await render(<App />);
    expect(await screen.findByText(/isn't configured in this build/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await act(async () => {});
  });
});
