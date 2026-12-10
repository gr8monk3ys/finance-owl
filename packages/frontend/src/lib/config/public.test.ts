import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/public', () => ({
  PUBLIC_SITE_URL: undefined,
  PUBLIC_COMPANY_NAME: undefined,
  PUBLIC_LEGAL_ENTITY_NAME: undefined,
  PUBLIC_COMPANY_ADDRESS: undefined,
  PUBLIC_SUPPORT_EMAIL: undefined,
  PUBLIC_PRIVACY_EMAIL: undefined,
  PUBLIC_LEGAL_EMAIL: undefined,
  PUBLIC_SECURITY_EMAIL: undefined,
}));

// financeowl.com is not a domain the owner holds, so mail to its support@,
// privacy@, legal@ and security@ went nowhere. Unset, they reach his Gmail.
describe('public contact addresses', () => {
  it("fall back to the owner's Gmail, tagged for Finance Owl", async () => {
    const { publicSite } = await import('./public');

    for (const address of [
      publicSite.supportEmail,
      publicSite.privacyEmail,
      publicSite.legalEmail,
      publicSite.securityEmail,
    ]) {
      expect(address).toBe('lorenzosca7+financeowl@gmail.com');
    }
  });
});
