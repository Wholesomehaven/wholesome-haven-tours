import { createFileRoute } from "@tanstack/react-router";
import {
  driveOauthStateCookie,
  intakeDriveAdminDenied,
  intakeDriveAuthUrl,
  intakeDriveConfigured,
  intakePublicOrigin,
  newDriveOauthState,
} from "@/lib/intake-drive.server";

export const Route = createFileRoute("/api/intake/google/connect")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const denied = await intakeDriveAdminDenied(request);
        if (denied) return denied;
        if (!intakeDriveConfigured()) {
          return new Response(
            "Google Drive is not configured on this server yet. The same Google client used for tour email needs to be present, and this redirect address must be added in Google Cloud: https://tours.wholesomehavensd.com/api/intake/google/callback",
            { status: 503 },
          );
        }
        const origin = intakePublicOrigin(request);
        const state = newDriveOauthState();
        const secure = origin.startsWith("https://");
        const response = Response.redirect(intakeDriveAuthUrl(origin, state), 302);
        response.headers.append("Set-Cookie", driveOauthStateCookie(state, secure));
        return response;
      },
    },
  },
});
