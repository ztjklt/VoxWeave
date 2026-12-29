import { randomUUID } from 'node:crypto'

// Synthetic input for redaction tests. Do not put a person's contact details in a fixture.
export const syntheticMobile = '13' + '012'.repeat(3)

// Only for stubbed providers and redaction checks. Never read a developer's account.
export function mockCredential() {
  return 'test-value-' + randomUUID()
}
