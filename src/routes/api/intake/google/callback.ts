import { createFileRoute } from "@tanstack/react-router";
import {
  clearDriveOauthStateCookie,
  exchangeIntakeDriveCode,
  intakeDriveAdminDenied,
  intakePublicOrigin,
  readDriveOauthCookie,
} from "@/lib/intake-drive.server";
import { SITE } from "@/lib/site";

export const Route = createFileRoute("/api/intake/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const origin = intakePublicOrigin(request);
          const secure = origin.startsWith("https://");
          const url = new URL(request.url);
          const error = url.searchParams.get("error");
          const code = url.searchParams.get("code");
          const state = url.searchParams.get("state") ?? "";
          const saved = readDriveOauthCookie(request);
          const finish = (title: string, body: string, ok: boolean) => {
            const page = htmlPage(title, body, ok);
            page.headers.append("Set-Cookie", clearDriveOauthStateCookie(secure));
            return page;
          };
          if (!saved || saved.state !== state) {
            return finish(
              "Google Drive was not connected",
              "This connection link expired or did not match. Open Family intakes and tap Connect Google Drive again. Do not refresh this page.",
              false,
            );
          }
          const denied = await intakeDriveAdminDenied(request);
          if (denied) return finish("Google Drive was not connected", "Sign in as a Wholesome Haven administrator, then connect Drive again.", false);
          if (error || !code) {
            return finish(
              "Google Drive was not connected",
              error
                ? `Google didn't finish the connection (${error}). If it mentions the redirect address, add https://tours.wholesomehavensd.com/api/intake/google/callback in Google Cloud, then try again.`
                : "The sign-in did not include an authorization code. Open Family intakes and choose Connect Google Drive again.",
              false,
            );
          }
          try {
            await exchangeIntakeDriveCode(code, saved.redirectUri);
            return finish(
              "Google Drive is connected",
              `Family intakes can now be filed in the Residents folder for ${SITE.adminEmail}. You can close this tab and file any waiting forms from the review page.`,
              true,
            );
          } catch (err) {
            const message = err instanceof Error ? err.message : "Could not connect Google Drive.";
            return finish("Google Drive was not connected", message, false);
          }
        } catch (err) {
          console.error("[intake-drive] callback failed", err);
          return htmlPage(
            "Google Drive was not connected",
            "Something went wrong while finishing the Google Drive connection. Open Family intakes and choose Connect Google Drive again.",
            false,
          );
        }
      },
    },
  },
});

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

function htmlPage(title: string, body: string, ok: boolean) {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(body);
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${safeTitle}</title></head>
<body style="font-family:Georgia,serif;background:#f4efe6;color:#2c2a1f;display:grid;min-height:100vh;place-items:center;margin:0" data-drive-connect="redirect-pinned">
<main style="max-width:32rem;padding:2rem"><h1 style="color:${ok ? "#5a7344" : "#8f3d3d"}">${safeTitle}</h1><p>${safeBody}</p>
<p><a href="/welcome/admin">Back to family intakes</a></p></main></body></html>`,
    { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}
