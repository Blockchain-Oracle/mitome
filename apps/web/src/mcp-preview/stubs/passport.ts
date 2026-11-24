// The preview never scans a passport.
export async function requestPassport(): Promise<never> {
  throw new Error('The preview does not run checks');
}
