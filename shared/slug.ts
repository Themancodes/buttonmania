/** However a session name was typed or linked, as it appears in a link: `Oruga  Mojada` is `oruga-mojada`. */
export function slugOf(text: string): string {
  try { text = decodeURIComponent(text); } catch { /* not encoded: use it as it is */ }
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
}
