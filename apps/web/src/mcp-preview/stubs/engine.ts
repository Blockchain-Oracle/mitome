// The preview never proves or sends anything: Midnight's engine stays out of its bundle.
export const PROOF_FRESH_MS = 0;
export async function openEngine(): Promise<never> {
  throw new Error('The preview does not send answers');
}
