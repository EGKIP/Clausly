import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string, opts?: Intl.DateTimeFormatOptions) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    ...opts,
  }).format(d);
}

// Whole calendar days from today to `date` in the viewer's timezone. A date-only
// string ("2026-12-08") is that calendar day, not UTC midnight, which would be
// off by one for anyone outside UTC depending on the time of day.
export function daysUntil(date: Date | string) {
  const dateOnly = typeof date === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) : null;
  const d = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(typeof date === "string" ? date : date.getTime());
  d.setHours(0, 0, 0, 0);
  const today = new Date(Date.now());
  today.setHours(0, 0, 0, 0);
  // Round, not ceil: a DST change makes a calendar day 23 or 25 hours long.
  return Math.round((d.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function relativeDay(date: Date | string) {
  const days = daysUntil(date);
  if (days < 0) return `${Math.abs(days)} days ago`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return `In ${days} days`;
  if (days < 30) return `In ${Math.round(days / 7)} weeks`;
  if (days < 365) return `In ${Math.round(days / 30)} months`;
  return `In ${Math.round(days / 365)} years`;
}
