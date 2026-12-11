export async function computeSlipId(studentId: string, email: string): Promise<string> {
  const canonical = `dfc20283-slip-v1:${studentId.trim().toUpperCase()}:${email.trim().toLowerCase()}`;
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
