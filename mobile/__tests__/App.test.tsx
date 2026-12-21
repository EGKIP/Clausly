import { render, screen } from "@testing-library/react-native";
import App, { LEGAL_NOTICE } from "../App";

describe("App shell", () => {
  it("renders the app name as a header", async () => {
    await render(<App />);
    expect(screen.getByRole("header", { name: "Clausly" })).toBeTruthy();
  });

  it("shows the legal-information notice", async () => {
    await render(<App />);
    expect(screen.getByText(LEGAL_NOTICE)).toBeTruthy();
  });
});
