// Titles match the web's FAILURE_CATEGORY_COPY (src/lib/ai/failure-categories.ts).
// The messages leave out actions the app does not have yet (re-analyze, paste text).
const UNKNOWN = {
  title: "We couldn't read this contract",
  message: "An unexpected error stopped the analysis. The original file is safe and still in your library.",
};

const COPY: Record<string, { title: string; message: string }> = {
  unsupported_file: {
    title: "This file couldn't be read",
    message: "The uploaded file doesn't look like a valid PDF.",
  },
  storage_error: {
    title: "We couldn't retrieve the file",
    message: "Something went wrong reading the uploaded file from storage.",
  },
  extraction_timeout: {
    title: "This document took too long to read",
    message: "The PDF is unusually large or complex and timed out during text extraction.",
  },
  no_text: {
    title: "No readable text found",
    message: "This looks like an image-only scan or a layout without readable text.",
  },
  provider_error: {
    title: "Analysis failed",
    message: "The analysis didn't come back in the expected format. This is usually temporary.",
  },
  stuck_timeout: {
    title: "Analysis didn't finish in time",
    message: "This document was still processing after several attempts and was stopped.",
  },
  unknown: UNKNOWN,
};

export const FAILURE_NEXT_STEP = "To re-analyze it, open this contract in Clausly on the web.";

export function failureCopy(category: string | null) {
  return category && Object.hasOwn(COPY, category) ? COPY[category] : UNKNOWN;
}
