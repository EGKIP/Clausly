import { Platform } from "react-native";
import { InstrumentSerif_400Regular, useFonts } from "@expo-google-fonts/instrument-serif";

// Web headlines use Instrument Serif. Until it loads (or if it fails) fall back
// to the system serif so the layout never waits on a font.
export const SERIF_FALLBACK = Platform.select({ ios: "Georgia", default: "serif" });

export function useSerifFont(): string {
  const [loaded] = useFonts({ InstrumentSerif_400Regular });
  return loaded ? "InstrumentSerif_400Regular" : (SERIF_FALLBACK as string);
}
