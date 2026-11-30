import { DEFAULT_SCRYPT_PARAMS, ScryptPasswordHasher } from './scrypt-password-hasher.js';

// Cheap parameters keep the suite fast; one test below uses the real defaults.
const hasher = new ScryptPasswordHasher({ N: 2 ** 10, r: 8, p: 1 });

describe('ScryptPasswordHasher', () => {
  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('yeni-parol-2026');
    await expect(hasher.verify('yeni-parol-2026', hash)).resolves.toBe(true);
    await expect(hasher.verify('yeni-parol-2027', hash)).resolves.toBe(false);
  });

  it('uses a fresh salt every time', async () => {
    const [a, b] = await Promise.all([hasher.hash('same'), hasher.hash('same')]);
    expect(a).not.toBe(b);
  });

  it('stores parameters with the hash and never the password', async () => {
    const hash = await hasher.hash('yeni-parol-2026');
    expect(hash).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(hash).not.toContain('yeni-parol');
  });

  it('verifies hashes made with other parameters (they travel with the hash)', async () => {
    const strong = new ScryptPasswordHasher(DEFAULT_SCRYPT_PARAMS);
    const hash = await strong.hash('köhnə-parol');
    await expect(hasher.verify('köhnə-parol', hash)).resolves.toBe(true);
  });

  it('treats NFC and NFD forms of the same text as equal (ə typed on different keyboards)', async () => {
    const hash = await hasher.hash('Gülnarə-2026'.normalize('NFC'));
    await expect(hasher.verify('Gülnarə-2026'.normalize('NFD'), hash)).resolves.toBe(true);
  });

  it.each(['', 'bcrypt$x', 'scrypt$0$8$1$aa$bb', 'scrypt$abc$8$1$aa$bb'])(
    'returns false (no throw) for malformed stored hash %j',
    async (stored) => {
      await expect(hasher.verify('x', stored)).resolves.toBe(false);
    },
  );
});
