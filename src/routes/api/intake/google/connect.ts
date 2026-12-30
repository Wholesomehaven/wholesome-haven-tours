import { createFileRoute } from "@tanstack/react-router";
import {
  driveOauthStateCookie,
  intakeDriveAdminDenied,
  intakeDriveAuthUrl,
  intakeDriveConfigured,
  intakeDriveRedirectUri,
  intakePublicOrigin,
  newDriveOauthState,
} from "@/lib/intake-drive.server";

const REDIRECT = "https://tours.wholesomehavensd.com/api/intake/google/callback";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "\u0026amp;";
      case "<":
        return "\u0026lt;";
      case ">":
        return "\u0026gt;";
      case '"':
        return "\u0026quot;";
      default:
        return "\u0026#39;";
    }
  });
}

function failPage(body: string, status = 500) {
  const title = "Google Drive was not connected";
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${title}</title></head>
<body style="font-family:Georgia,serif;background:#f4efe6;color:#2c2a1f;margin:0;min-height:100vh;display:grid;place-items:center">
<main style="max-width:32rem;padding:1.5rem"><h1 style="color:#8f3d3d;font-size:1.75rem">${title}</h1><p>${escapeHtml(body)}</p>
<p><a href="/welcome/admin">Back to family intakes</a></p></main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export const Route = createFileRoute("/api/intake/google/connect")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const denied = await intakeDriveAdminDenied(request);
          if (denied) return denied;
          if (!intakeDriveConfigured()) {
            return failPage(
              `Google Drive is not configured on this server yet. The Google client used for tour email needs to be present, and this redirect address must be added in Google Cloud: ${REDIRECT}`,
              503,
            );
          }
          const origin = intakePublicOrigin(request);
          const state = newDriveOauthState();
          const secure = origin.startsWith("https://");
          const redirectUri = intakeDriveRedirectUri(origin);
          const headers = new Headers({ Location: intakeDriveAuthUrl(origin, state) });
          headers.append("Set-Cookie", driveOauthStateCookie(state, redirectUri, secure));
          return new Response(null, { status: 302, headers });
        } catch (err) {
          console.error("[intake-drive] connect failed", err);
          return failPage(
            `We couldn't start the Google Drive connection. Go back to Family intakes and try again. If Google says the redirect address is not allowed, add ${REDIRECT} to the same Google Cloud client used for tour email.`,
          );
        }
      },
    },
  },
});
