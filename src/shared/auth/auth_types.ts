export type IdentityProvider = 'google' | 'apple';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}
