export function keyId(wrapped: string): string;
export function manifest(input: {
  file: string;
  tag: string;
  signature: string;
  pubkey: string;
  date: string;
}): {
  version: string;
  pub_date: string;
  platforms: Record<string, { signature: string; url: string }>;
};
