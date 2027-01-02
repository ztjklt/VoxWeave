// A legacy archive may lack the original recording journal. The parser
// and the editor must see the same veto, even when building a fresh view.
// This association cannot grant permission or survive a serialization.
const unverified = new WeakSet()
export function markUnverified(record, row) {
  unverified.add(record)
  if (row) unverified.add(row)
}
export const unverifiedValueRecord = (record, row) => unverified.has(record) || unverified.has(row)

export const disputedReading = (r, row) => !!(r?.nameEdited || r?.heard || r?.verifiedShort || r?.replayed ||
  unverifiedValueRecord(r, row))
