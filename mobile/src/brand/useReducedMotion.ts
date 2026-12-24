import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

// True when the user turned on Reduce Motion. Defaults to true until known, so
// nothing animates for a user who asked it not to.
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => live && setReduced(value));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
