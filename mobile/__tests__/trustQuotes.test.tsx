import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Animated, Keyboard } from "react-native";
import { ROTATE_MS, TRUST_QUOTES, TrustQuotes } from "../src/brand/TrustQuotes";
import { ThemeProvider } from "../src/theme/ThemeProvider";

jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock");
  return mock.default;
});

function setup(reduceMotion = false) {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(reduceMotion);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() } as never);
  const handlers: Record<string, () => void> = {};
  jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, fn: () => void) => {
    handlers[event] = fn;
    return { remove: jest.fn() };
  }) as never);
  return handlers;
}

const mountQuotes = () =>
  render(
    <ThemeProvider>
      <TrustQuotes serif="serif" />
    </ThemeProvider>,
  );

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("TrustQuotes", () => {
  it("rolls to the next quote after the interval", async () => {
    setup();
    await mountQuotes();
    await act(async () => {}); // reduce-motion preference resolves
    expect(screen.getByLabelText(new RegExp(TRUST_QUOTES[0].label))).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(ROTATE_MS + 2000);
    });
    expect(screen.getByLabelText(new RegExp(TRUST_QUOTES[1].label))).toBeTruthy();
  });

  it("does not swap the quote when paused mid-transition, even if the stopped exit reports completion", async () => {
    const handlers = setup();
    // Hold the exit animation open so the pause lands in the middle of it.
    const pending: ((result: { finished: boolean }) => void)[] = [];
    const stop = jest.fn();
    const parallel = jest.spyOn(Animated, "parallel").mockImplementation((() => ({
      start: (cb?: (result: { finished: boolean }) => void) => {
        if (cb) pending.push(cb);
      },
      stop,
      reset: jest.fn(),
    })) as never);
    await mountQuotes();
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(ROTATE_MS + 50); // exit begins
    });
    expect(parallel).toHaveBeenCalledTimes(1);

    await act(async () => handlers.keyboardWillShow()); // user taps a field mid-roll
    expect(stop).toHaveBeenCalled(); // the running animation is stopped

    // Both a stopped (finished: false) and a late-completing callback must be ignored.
    await act(async () => pending[0]({ finished: false }));
    await act(async () => pending[0]({ finished: true }));
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(parallel).toHaveBeenCalledTimes(1); // no enter animation, no new roll
    expect(screen.getByLabelText(new RegExp(TRUST_QUOTES[0].label))).toBeTruthy();
    expect(screen.queryByLabelText(new RegExp(TRUST_QUOTES[1].label))).toBeNull();
  });

  it("never rolls under Reduce Motion", async () => {
    setup(true);
    await mountQuotes();
    await act(async () => {});
    await act(async () => {
      jest.advanceTimersByTime(ROTATE_MS * 3);
    });
    expect(screen.getByLabelText(new RegExp(TRUST_QUOTES[0].label))).toBeTruthy();
  });
});
