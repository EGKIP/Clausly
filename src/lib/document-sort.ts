import type { ContractDoc } from "@/lib/mock-data";

/**
 * "Ends soonest" comparator for the documents list. Sorts on the ISO
 * `endsDate` (YYYY-MM-DD compares correctly as a string) and puts documents
 * with no end date last. Parsing the display string (`ends`, e.g. "—") gave
 * NaN for undated documents, which made the whole sort inconsistent.
 */
export function compareByEndDate(a: Pick<ContractDoc, "endsDate">, b: Pick<ContractDoc, "endsDate">) {
  const left = a.endsDate?.slice(0, 10) || null;
  const right = b.endsDate?.slice(0, 10) || null;
  if (left === right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return left < right ? -1 : 1;
}
