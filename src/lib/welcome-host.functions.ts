import { createServerFn } from "@tanstack/react-start";
import { isWelcomeHost } from "@/lib/welcome-host";

export const resolveWelcome = createServerFn({ method: "GET" }).handler(async () => {
  const { getRequest } = await import("@tanstack/react-start/server");
  const req = getRequest();
  const host = req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  return { welcome: isWelcomeHost(host) };
});
