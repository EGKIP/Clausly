import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import App from "../App";
import {
  AuthProvider,
  GENERIC_ERROR_MESSAGE,
  INVALID_CREDENTIALS_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  useAuth,
} from "../src/auth/AuthProvider";
import { EXPIRED_MESSAGE } from "../src/screens/SignInScreen";
import { createFakeAuth, makeSession } from "../test-utils/fakeAuth";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>(
    "react-native-safe-area-context/jest/mock",
  );
  return mock.default;
});

const EMAIL = "reader@example.test";
const PASSWORD = "correct-horse-battery";

async function fillAndSubmit(email = EMAIL, password = PASSWORD) {
  await fireEvent.changeText(screen.getByLabelText("Email"), email);
  await fireEvent.changeText(screen.getByLabelText("Password"), password);
  await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
}

describe("session restore and loading", () => {
  it("shows only a loading state until restoration finishes, then the sign-in form", async () => {
    const fake = createFakeAuth(null);
    let release!: () => void;
    fake.auth.getSession.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ data: { session: null }, error: null });
        }),
    );
    await render(<App client={fake.client} />);

    expect(screen.getByLabelText("Loading")).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Documents" })).toBeNull();
    expect(screen.queryByRole("header", { name: "Sign in" })).toBeNull();

    await act(async () => release());
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByLabelText("Loading")).toBeNull();
  });

  it("restores a stored session on launch without showing the sign-in form", async () => {
    const fake = createFakeAuth(makeSession());
    await render(<App client={fake.client} />);
    expect(await screen.findByRole("header", { name: "Documents" })).toBeTruthy();
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(fake.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("falls back to sign-in, with no expiry banner, when restoration fails", async () => {
    const fake = createFakeAuth(null);
    fake.auth.getSession.mockRejectedValueOnce(new Error("keychain unavailable"));
    await render(<App client={fake.client} />);
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByText(EXPIRED_MESSAGE)).toBeNull();
  });
});

describe("sign-in", () => {
  it("keeps the button disabled until both fields are filled", async () => {
    const fake = createFakeAuth(null);
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Email"), EMAIL);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText("Password"), PASSWORD);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("signs in, trims the email, and reveals the tabs", async () => {
    const fake = createFakeAuth(null);
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: makeSession(), user: null },
      error: null,
    });
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fillAndSubmit(`  ${EMAIL} `);
    expect(await screen.findByRole("header", { name: "Documents" })).toBeTruthy();
    expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: PASSWORD });
  });

  it("disables the form and shows progress while the request is in flight", async () => {
    const fake = createFakeAuth(null);
    let finish!: () => void;
    fake.auth.signInWithPassword.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              data: { session: null, user: null },
              error: { status: 400, code: "invalid_credentials", name: "AuthApiError" },
            });
        }),
    );
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fireEvent.changeText(screen.getByLabelText("Email"), EMAIL);
    await fireEvent.changeText(screen.getByLabelText("Password"), PASSWORD);
    // Don't await the press: it resolves only when the pending request does.
    void fireEvent.press(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled());
    expect(fake.auth.signInWithPassword).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(await screen.findByText(INVALID_CREDENTIALS_MESSAGE)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("shows a generic message for invalid credentials and stays on the form", async () => {
    const fake = createFakeAuth(null);
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fillAndSubmit(EMAIL, "wrong-password");
    expect(await screen.findByText(INVALID_CREDENTIALS_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Documents" })).toBeNull();
    // The email must not be echoed back in an error.
    expect(screen.queryByText(new RegExp(EMAIL))).toBeNull();
  });

  it("shows a connectivity message when the network fails", async () => {
    const fake = createFakeAuth(null);
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { status: 0, name: "AuthRetryableFetchError" },
    });
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fillAndSubmit();
    expect(await screen.findByText(NETWORK_ERROR_MESSAGE)).toBeTruthy();
  });

  it("shows a generic message for unexpected server errors", async () => {
    const fake = createFakeAuth(null);
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: { status: 500, name: "AuthApiError" },
    });
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fillAndSubmit();
    expect(await screen.findByText(GENERIC_ERROR_MESSAGE)).toBeTruthy();
  });

  it("never logs credentials or tokens", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      jest.spyOn(console, method).mockImplementation(() => undefined),
    );
    const fake = createFakeAuth(null);
    fake.auth.signInWithPassword.mockResolvedValueOnce({
      data: { session: makeSession(), user: null },
      error: null,
    });
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Sign in" });
    await fillAndSubmit();
    await screen.findByRole("header", { name: "Documents" });
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    for (const secret of [PASSWORD, "access-token-1", "refresh-token-1"]) {
      expect(logged).not.toContain(secret);
    }
    spies.forEach((spy) => spy.mockRestore());
  });
});

describe("expired sessions", () => {
  it("returns to sign-in with a notice when a live session is revoked or can't refresh", async () => {
    const fake = createFakeAuth(makeSession());
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Documents" });

    await act(async () => fake.emit("SIGNED_OUT", null));

    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByText(EXPIRED_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Documents" })).toBeNull();
  });

  it("stays signed in across a token refresh and serves the new bearer token", async () => {
    const fake = createFakeAuth(makeSession());
    let getToken!: () => Promise<string | null>;
    function Probe() {
      getToken = useAuth().getAccessToken;
      return null;
    }
    await render(
      <AuthProvider client={fake.client}>
        <Probe />
      </AuthProvider>,
    );
    await waitFor(() => expect(getToken).toBeDefined());
    expect(await getToken()).toBe("access-token-1");

    await act(async () =>
      fake.emit("TOKEN_REFRESHED", makeSession({ access_token: "access-token-2" })),
    );
    expect(await getToken()).toBe("access-token-2");

    await act(async () => fake.emit("SIGNED_OUT", null));
    expect(await getToken()).toBeNull();
  });
});

describe("sign-out", () => {
  async function openSettings(fake: ReturnType<typeof createFakeAuth>) {
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Documents" });
    await fireEvent.press(screen.getByRole("button", { name: /Settings/ }));
    await screen.findByRole("header", { name: "Settings" });
  }

  it("clears the session, hides the tabs, and does not show an expiry notice", async () => {
    const fake = createFakeAuth(makeSession());
    await openSettings(fake);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(fake.auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(EXPIRED_MESSAGE)).toBeNull();
    expect(screen.queryByRole("header", { name: "Settings" })).toBeNull();
  });

  it("stays signed out on the next launch", async () => {
    const fake = createFakeAuth(makeSession());
    await openSettings(fake);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByRole("header", { name: "Sign in" });

    // Relaunch: a fresh tree against the same (now empty) store.
    await render(<App client={fake.client} />);
    expect((await screen.findAllByRole("header", { name: "Sign in" })).length).toBeGreaterThan(0);
  });

  it("still signs out locally when the server revoke fails (offline)", async () => {
    const fake = createFakeAuth(makeSession());
    fake.auth.signOut
      .mockImplementationOnce(async () => ({ error: { name: "AuthRetryableFetchError", status: 0 } }))
      .mockImplementationOnce(async () => {
        fake.setSession(null);
        return { error: null };
      });
    await openSettings(fake);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("header", { name: "Sign in" })).toBeTruthy();
    expect(fake.auth.signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
  });
});

describe("app lifecycle refresh", () => {
  it("auto-refreshes only while the app is in the foreground", async () => {
    const handlers: ((state: string) => void)[] = [];
    const handler = (state: string) => handlers.forEach((listener) => listener(state));
    const remove = jest.fn();
    jest
      .spyOn(AppState, "addEventListener")
      .mockImplementation(((_type: string, listener: (state: string) => void) => {
        handlers.push(listener);
        return { remove };
      }) as unknown as typeof AppState.addEventListener);

    const fake = createFakeAuth(makeSession());
    await render(<App client={fake.client} />);
    await screen.findByRole("header", { name: "Documents" });
    fake.auth.startAutoRefresh.mockClear();
    fake.auth.stopAutoRefresh.mockClear();

    await act(async () => handler("background"));
    expect(fake.auth.stopAutoRefresh).toHaveBeenCalledTimes(1);
    await act(async () => handler("active"));
    expect(fake.auth.startAutoRefresh).toHaveBeenCalledTimes(1);

    jest.restoreAllMocks();
  });
});
