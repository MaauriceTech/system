/**
 * Formats a user's full legal name into a peer-to-peer / public display name.
 * For privacy and safety, peer users see either the single name or First Name + Last Initial.
 * E.g., "Grace Maina" -> "Grace M."
 * E.g., "Wangari" -> "Wangari"
 * E.g., "John Peter Kamau" -> "John K."
 */
export function formatDisplayName(fullName?: string | null): string {
  if (!fullName) return '';
  const trimmed = fullName.trim();
  if (!trimmed) return '';

  const parts = trimmed.split(/\s+/);
  if (parts.length <= 1) {
    return parts[0];
  }

  const firstName = parts[0];
  const lastPart = parts[parts.length - 1];
  const initial = lastPart.charAt(0).toUpperCase();

  return `${firstName} ${initial}.`;
}
