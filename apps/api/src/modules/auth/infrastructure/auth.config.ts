export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export type AuthConfig = {
  jwtSecret: string;
  resetCodePepper: string;
};

const MIN_SECRET_LENGTH = 32;

/** Fail fast at startup instead of signing tokens with an empty or weak key. */
export function readAuthConfig(env: NodeJS.ProcessEnv): AuthConfig {
  const read = (name: string) => {
    const value = env[name];
    if (!value || value.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `${name} is missing or shorter than ${MIN_SECRET_LENGTH} chars. ` +
          `Generate one: node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`,
      );
    }
    return value;
  };
  return { jwtSecret: read('JWT_SECRET'), resetCodePepper: read('RESET_CODE_PEPPER') };
}
