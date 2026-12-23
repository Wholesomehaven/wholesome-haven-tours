/** Hosts that should show the family intake instead of tour booking. */
export function isWelcomeHost(host: string | null | undefined): boolean {
  const name = (host || "").toLowerCase().split(":")[0]?.trim() ?? "";
  if (!name) return false;
  if (name === "tours.wholesomehavensd.com") return false;
  if (name === "wholesome-haven-tours-production.up.railway.app") return false;
  if (name === "welcome.wholesomehavensd.com") return true;
  if (name === "localhost" || name === "127.0.0.1" || name === "[::1]") return true;
  if (name.endsWith(".grok-sandbox.com")) return true;
  return false;
}
