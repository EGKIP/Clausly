"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, LogOut, Mail, Save, ShieldAlert, Sparkles, User } from "lucide-react";
import { PageBody, PageHeader, SectionHeader } from "@/components/dashboard/page-header";
import { NotificationPreferences } from "@/components/dashboard/settings/notification-preferences";
import type { notificationPreferencesSchema } from "@/lib/validation/schemas";
import type { z } from "zod";

type NotificationPreferencesShape = z.infer<typeof notificationPreferencesSchema>;
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { signOut } from "@/lib/auth/actions";
import type { PlanName } from "@/lib/billing/limits";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useDismissOnEscape } from "@/lib/hooks/use-dismiss-on-escape";

type Profile = {
  displayName: string;
  email: string;
  mockMode: boolean;
  notificationPreferences: NotificationPreferencesShape;
  plan: PlanName;
  usage: {
    documents: {
      current: number;
      limit: number | null;
    };
  };
};

const fallbackProfile: Profile = {
  displayName: "Demo User",
  email: "demo@clausly.app",
  mockMode: true,
  notificationPreferences: { email: true },
  plan: "free",
  usage: { documents: { current: 0, limit: 5 } },
};

export default function SettingsPage() {
  const [profile, setProfile] = React.useState<Profile>(fallbackProfile);
  const [displayName, setDisplayName] = React.useState(fallbackProfile.displayName);
  const [status, setStatus] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [confirmEmail, setConfirmEmail] = React.useState("");
  const [deleteStatus, setDeleteStatus] = React.useState<"idle" | "deleting" | "error">("idle");
  const [deleteMessage, setDeleteMessage] = React.useState<string | null>(null);
  const [billingStatus, setBillingStatus] = React.useState<"idle" | "loading" | "error">("idle");
  const [billingMessage, setBillingMessage] = React.useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = React.useState(false);
  const [profileLoadAttempt, setProfileLoadAttempt] = React.useState(0);
  const deletePanelRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    let cancelled = false;
    async function loadProfile() {
      try {
        const response = await fetch("/api/profile");
        if (cancelled) return;
        if (!response.ok) {
          setProfileLoadError(true);
          return;
        }
        const payload = (await response.json()) as Profile;
        if (cancelled) return;
        setProfile(payload);
        setDisplayName(payload.displayName);
        setProfileLoadError(false);
      } catch {
        if (!cancelled) setProfileLoadError(true);
      }
    }
    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [profileLoadAttempt]);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("upgraded") !== "1") return;

    toast.success("Welcome to Pro!");
    url.searchParams.delete("upgraded");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.mockMode) return;

    setStatus("saving");
    setMessage(null);
    const previous = profile;
    const optimistic = { ...profile, displayName };
    setProfile(optimistic);

    function fail(error: string) {
      setProfile(previous);
      setDisplayName(previous.displayName);
      setStatus("error");
      setMessage(error);
      toast.error(error);
    }

    // fetch rejects on a network failure; without this the button stays on
    // "Saving..." and the optimistic name sticks until a reload.
    let response: Response;
    try {
      response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName }),
      });
    } catch {
      fail("Profile could not be saved. Check your connection and try again.");
      return;
    }

    if (!response.ok) {
      const payload = await response.json().catch(() => ({ error: "Profile could not be saved." }));
      fail(payload.error ?? "Profile could not be saved.");
      return;
    }

    const payload = (await response.json().catch(() => null)) as Profile | null;
    if (!payload) {
      fail("Profile could not be saved.");
      return;
    }
    setProfile(payload);
    setDisplayName(payload.displayName);
    setStatus("saved");
    setMessage("Profile saved.");
    toast.success("Profile saved.");
  }

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.mockMode || confirmEmail !== profile.email) return;

    setDeleteStatus("deleting");
    setDeleteMessage(null);

    // A network failure must release the dialog: while "deleting", Close,
    // Escape and the backdrop are all disabled.
    let response: Response;
    try {
      response = await fetch("/api/profile", { method: "DELETE" });
    } catch {
      setDeleteStatus("error");
      setDeleteMessage("Account could not be deleted. Check your connection and try again.");
      return;
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => ({ error: "Account could not be deleted." }));
      setDeleteStatus("error");
      setDeleteMessage(payload.error ?? "Account could not be deleted.");
      return;
    }

    window.location.assign("/?account=deleted");
  }

  function closeDeleteConfirm() {
    setConfirmOpen(false);
    setConfirmEmail("");
    setDeleteMessage(null);
    setDeleteStatus("idle");
  }

  useDismissOnEscape(confirmOpen && deleteStatus !== "deleting", closeDeleteConfirm);

  React.useEffect(() => {
    if (!confirmOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const panel = deletePanelRef.current;
      if (!panel) return;
      const focusable = getFocusableElements(panel);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmOpen]);

  React.useEffect(() => {
    if (!confirmOpen) return;
    const panel = deletePanelRef.current;
    if (!panel) return;
    const focusable = getFocusableElements(panel);
    (focusable[0] ?? panel).focus();
  }, [confirmOpen]);

  async function startCheckout() {
    await startBillingRedirect("/api/billing/checkout", "Checkout could not be started.");
  }

  async function startPortal() {
    await startBillingRedirect("/api/billing/portal", "Billing portal could not be opened.");
  }

  async function startBillingRedirect(endpoint: string, fallback: string) {
    setBillingStatus("loading");
    setBillingMessage(null);

    const response = await fetch(endpoint, { method: "POST" }).catch(() => null);
    if (!response) {
      setBillingStatus("error");
      setBillingMessage(fallback);
      toast.error(fallback);
      return;
    }
    const payload = await response.json().catch(() => ({ error: fallback }));
    if (!response.ok || typeof payload.url !== "string") {
      const error = payload.error ?? fallback;
      setBillingStatus("error");
      setBillingMessage(error);
      toast.error(error);
      return;
    }

    window.location.assign(payload.url);
  }

  return (
    <PageBody className="max-w-[1080px]">
      <PageHeader
        eyebrow="Account"
        title="Settings"
        description="A quiet place for profile details, reminder preferences, and account controls."
      />

      <div className="mt-10 grid gap-8">
        <section>
          <SectionHeader
            title="Profile"
            description="Your display name appears in workspace greetings. Email is managed by your sign-in provider."
          />
          <Card className="p-4 sm:p-6">
            {profileLoadError && (
              <div className="mb-5 flex flex-col items-start gap-2 rounded-[var(--radius-sm)] border border-[color-mix(in_oklch,var(--color-coral)_28%,var(--border))] bg-[var(--color-coral-soft)] px-3 py-2.5 text-[12.5px] text-[var(--color-coral-ink)] sm:flex-row sm:items-center sm:justify-between">
                <span>Couldn&apos;t load your profile. Showing placeholder data below.</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setProfileLoadAttempt((attempt) => attempt + 1)}
                >
                  Retry
                </Button>
              </div>
            )}
            <form onSubmit={saveProfile} className="grid gap-5">
              <label className="grid gap-2">
                <span className="inline-flex items-center gap-2 text-[12.5px] font-medium">
                  <User className="size-3.5 text-[var(--muted)]" />
                  Display name
                </span>
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  disabled={profile.mockMode || profileLoadError}
                  className="h-11 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--background)] px-3 text-[14px] outline-none transition-colors focus:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                />
              </label>

              <div className="grid gap-2">
                <span className="inline-flex items-center gap-2 text-[12.5px] font-medium">
                  <Mail className="size-3.5 text-[var(--muted)]" />
                  Email
                </span>
                <div className="flex h-11 items-center rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[14px] text-[var(--muted)]">
                  {profile.email}
                </div>
              </div>

              {message && (
                <p
                  className={
                    status === "error"
                      ? "rounded-[var(--radius-sm)] border border-[color-mix(in_oklch,var(--color-coral)_28%,var(--border))] bg-[var(--color-coral-soft)] px-3 py-2 text-[12.5px] text-[var(--color-coral-ink)]"
                      : "inline-flex items-center gap-1.5 text-[12.5px] text-[var(--accent-ink)]"
                  }
                >
                  {status === "saved" && <CheckCircle2 className="size-3.5" />}
                  {message}
                </p>
              )}

              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="min-h-11 w-full sm:w-auto"
                  disabled={
                    profile.mockMode || profileLoadError || status === "saving" || displayName.trim().length === 0
                  }
                >
                  <Save className="size-3.5" />
                  {status === "saving" ? "Saving..." : "Save profile"}
                </Button>
                {profile.mockMode && !profileLoadError && (
                  <span className="text-[12px] text-[var(--faint)]">
                    Mock mode: connect Supabase to edit your profile.
                  </span>
                )}
              </div>
            </form>
          </Card>
        </section>

        <section>
          <SectionHeader
            title="Email notifications"
            description="Choose which Clausly emails should reach your inbox."
          />
          <NotificationPreferences initialPlan={profile.plan} />
        </section>

        <section id="billing">
          <SectionHeader
            title="Plan"
            description="Your plan sets portfolio limits and unlocks portfolio-level intelligence."
          />
          <Card className="p-4 sm:p-6">
            <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={profile.plan === "pro" ? "iris" : "outline"}>
                    {profile.plan === "pro" && <Sparkles className="size-2.5" />}
                    {profile.plan === "pro" ? "Pro" : "Free"}
                  </Badge>
                  <span className="text-[12.5px] text-[var(--muted)]">
                    Current subscription
                  </span>
                </div>
                <p className="mt-4 text-[14px] font-medium">
                  Documents:{" "}
                  <span className="tabular-nums">
                    {profile.usage.documents.current} / {formatDocumentLimit(profile.usage.documents.limit)}
                  </span>
                </p>
                <DocumentUsageBar
                  current={profile.usage.documents.current}
                  limit={profile.usage.documents.limit}
                />
                <p className="mt-3 text-[12.5px] leading-relaxed text-[var(--muted)]">
                  {profile.plan === "pro"
                    ? "Your Pro plan includes unlimited documents, portfolio insights, and priority processing."
                    : "Pro unlocks unlimited documents, portfolio insights, and priority processing."}
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 md:w-auto md:items-end">
                {profile.plan === "free" ? (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={() => void startCheckout()}
                  disabled={billingStatus === "loading"}
                >
                  <Sparkles className="size-3.5" />
                  {billingStatus === "loading" ? "Opening checkout..." : "Upgrade to Pro"}
                </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    className="min-h-11 w-full sm:w-auto"
                    onClick={() => void startPortal()}
                    disabled={billingStatus === "loading"}
                  >
                    {billingStatus === "loading" ? "Opening portal..." : "Manage subscription"}
                  </Button>
                )}
                {billingMessage && (
                  <p className="max-w-[260px] text-left text-[12px] text-[var(--color-coral-ink)] md:text-right">
                    {billingMessage}
                  </p>
                )}
              </div>
            </div>
          </Card>
        </section>

        <section>
          <SectionHeader
            title="Preferences"
            description="Control theme and default reminder timing."
          />
          <div className="grid gap-4">
            <Card className="p-4 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-[12.5px] font-medium">Appearance</p>
                  <p className="mt-1 text-[12.5px] text-[var(--muted)]">
                    System follows your device. Light and dark are explicit.
                  </p>
                </div>
                <ThemeToggle />
              </div>
            </Card>
            <Card className="p-4 sm:p-6">
              <p className="text-[12.5px] font-medium">Reminder timing</p>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--muted)]">
                Each suggested reminder can be edited before approval, so important dates stay under your control.
              </p>
            </Card>
          </div>
        </section>

        <section>
          <SectionHeader title="Account" description="Session controls for this workspace." />
          <Card className="p-4 sm:p-6">
            <form action={signOut}>
              <Button type="submit" variant="secondary" size="md" className="min-h-11 w-full sm:w-auto">
                <LogOut className="size-3.5" />
                Sign out
              </Button>
            </form>
          </Card>
        </section>

        <section>
          <SectionHeader
            title="Danger zone"
            description="Sensitive account actions need a deliberate confirmation step."
          />
          <Card className="p-4 sm:p-6">
            <Button
              variant="outline"
              size="md"
              className="min-h-11 w-full border-[color-mix(in_oklch,var(--color-coral)_30%,var(--border))] text-[var(--color-coral-ink)] sm:w-auto"
              onClick={() => setConfirmOpen(true)}
            >
              <ShieldAlert className="size-3.5" />
              Delete account
            </Button>
          </Card>
        </section>
      </div>

      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[oklch(15%_0.02_260/0.45)] p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && deleteStatus !== "deleting") closeDeleteConfirm();
          }}
        >
          <form
            ref={deletePanelRef}
            onSubmit={deleteAccount}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-title"
            className="max-h-[calc(100vh-2rem)] w-full max-w-[460px] overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-float)] sm:p-6"
          >
            <div className="inline-flex size-10 items-center justify-center rounded-[var(--radius-sm)] border border-[color-mix(in_oklch,var(--color-coral)_28%,var(--border))] bg-[var(--color-coral-soft)] text-[var(--color-coral-ink)]">
              <AlertTriangle className="size-4" />
            </div>
            <h2 id="delete-account-title" className="mt-4 font-serif text-[24px] leading-tight tracking-[-0.01em]">
              Delete account
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--muted)]">
              This permanently removes your account, saved contracts, clauses, dates,
              reminders, and uploaded files. Type your email to confirm.
            </p>
            <label className="mt-5 grid gap-2">
              <span className="text-[12.5px] font-medium text-[var(--foreground)]">
                Confirm email
              </span>
              <input
                value={confirmEmail}
                onChange={(event) => setConfirmEmail(event.target.value)}
                placeholder={profile.email}
                disabled={profile.mockMode || deleteStatus === "deleting"}
                className="h-11 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--background)] px-3 text-[14px] outline-none transition-colors focus:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>
            {deleteMessage && (
              <p className="mt-4 rounded-[var(--radius-sm)] border border-[color-mix(in_oklch,var(--color-coral)_28%,var(--border))] bg-[var(--color-coral-soft)] px-3 py-2 text-[12.5px] text-[var(--color-coral-ink)]">
                {deleteMessage}
              </p>
            )}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 w-full sm:min-h-0 sm:w-auto"
                onClick={closeDeleteConfirm}
                disabled={deleteStatus === "deleting"}
              >
                Close
              </Button>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="min-h-11 w-full border-[color-mix(in_oklch,var(--color-coral)_42%,var(--border))] text-[var(--color-coral-ink)] hover:bg-[var(--color-coral-soft)] sm:min-h-0 sm:w-auto"
                disabled={profile.mockMode || confirmEmail !== profile.email || deleteStatus === "deleting"}
              >
                {deleteStatus === "deleting" ? "Deleting..." : "Delete permanently"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </PageBody>
  );
}

function formatDocumentLimit(limit: number | null) {
  return limit === null ? "Unlimited" : limit;
}

function DocumentUsageBar({ current, limit }: { current: number; limit: number | null }) {
  if (limit === null) return null;
  const safeLimit = Math.max(limit, 1);
  const pct = Math.min(100, Math.round((current / safeLimit) * 100));
  const warning = pct >= 80;
  return (
    <div
      className="mt-3 h-1.5 w-full max-w-[280px] overflow-hidden rounded-full bg-[var(--surface-2)]"
      role="progressbar"
      aria-valuenow={current}
      aria-valuemin={0}
      aria-valuemax={limit}
      aria-label={`${current} of ${limit} documents used`}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width,background-color] duration-500 ease-[var(--ease-out-quart)]",
          warning ? "bg-[var(--color-coral)]" : "bg-[var(--accent)]"
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function getFocusableElements(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((element) => !element.hasAttribute("disabled") && element.tabIndex !== -1);
}
