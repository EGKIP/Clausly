"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

/* Children render inside the button as-is so the parent server component can
 * compose lucide icons + label without serializing component types across the
 * server/client boundary. */
export function MarkOnboardedLink({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "text";
}) {
  const [pending, setPending] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  async function finish() {
    setPending(true);
    setFailed(false);
    const saved = await fetch("/api/onboarding/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).then((response) => response.ok, () => false);
    if (!saved) {
      setPending(false);
      setFailed(true);
      return;
    }
    // Full navigation: the sidebar has already prefetched dashboard routes as
    // redirects back to this page, and router.push would replay them.
    window.location.assign(href);
  }

  const error = failed && (
    <p role="alert" className="basis-full text-[12.5px] text-[var(--color-coral-ink)]">
      That didn&apos;t save. Please try again.
    </p>
  );

  if (variant === "text") {
    return (
      <>
        <button
          type="button"
          disabled={pending}
          onClick={finish}
          className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          {pending ? "Saving..." : children}
        </button>
        {error}
      </>
    );
  }

  return (
    <>
      <Button variant={variant} size="lg" disabled={pending} onClick={finish}>
        {pending ? "Saving..." : children}
      </Button>
      {error}
    </>
  );
}
