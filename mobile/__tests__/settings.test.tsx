import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../src/auth/AuthProvider";
import { SettingsScreen } from "../src/screens/SettingsScreen";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";

const originalUrl = process.env.EXPO_PUBLIC_API_URL;
const email = "reader@example.test";
const profile = {
  displayName: "Reader", email, notificationPreferences: { email: true },
  plan: "free", usage: { documents: { current: 0, limit: 5 } }, mockMode: false,
};

async function showSettings() {
  const auth = createFakeAuth(makeSession());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } }}><QueryClientProvider client={queryClient}><AuthProvider client={auth.client}>
    <SettingsScreen />
  </AuthProvider></QueryClientProvider></SafeAreaProvider>);
}

beforeEach(() => { process.env.EXPO_PUBLIC_API_URL = "https://staging.example.test"; });
afterEach(() => {
  if (originalUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = originalUrl;
  jest.restoreAllMocks();
});

function response(value: unknown) {
  return { status: 200, ok: true, text: async () => JSON.stringify(value) } as Response;
}

it("loads and saves the display name and reminder email setting", async () => {
  const fetch = jest.spyOn(global, "fetch").mockResolvedValueOnce(response(profile)).mockResolvedValueOnce(response({
    ...profile, displayName: "New name", notificationPreferences: { email: false },
  }));
  await showSettings();
  const name = await screen.findByLabelText("Display name");
  await fireEvent.changeText(name, "  New name  ");
  await fireEvent(screen.getByRole("switch", { name: "Reminder emails" }), "valueChange", false);
  await fireEvent.press(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByText("Changes saved.")).toBeTruthy();
  expect(fetch).toHaveBeenLastCalledWith("https://staging.example.test/api/profile", expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ displayName: "New name", notification_preferences: { email: false } }),
    headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }),
  }));
});

it("does not show editable settings for a mismatched account", async () => {
  jest.spyOn(global, "fetch").mockResolvedValue(response({ ...profile, email: "someone-else@example.test" }));
  await showSettings();
  expect(await screen.findByText("Could not load your profile.")).toBeTruthy();
  expect(screen.queryByLabelText("Display name")).toBeNull();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
});
