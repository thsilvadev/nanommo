const DEVELOPMENT_SECRET = 'dev_secret_key';

/** The one key that signs and checks every token. Production never falls back to a value that is in the repository. */
export function jwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET?.trim() ? env.JWT_SECRET : undefined;
  if (!secret && env.NODE_ENV === 'production') throw new Error('JWT_SECRET is not set: anyone could sign tokens with the development value.');
  return secret ?? DEVELOPMENT_SECRET;
}
