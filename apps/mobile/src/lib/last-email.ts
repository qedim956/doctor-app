import * as SecureStore from 'expo-secure-store';

// Remembers only the last email used to sign in (never the password), so login is one field.
const KEY = 'last-login-email';

export async function readLastEmail(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

export async function saveLastEmail(email: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(KEY, email);
  } catch {
    // not critical
  }
}
