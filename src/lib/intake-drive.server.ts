import { randomBytes } from "node:crypto";
import { env } from "./env.server";
import { getSql } from "./db";
import { SITE } from "./site";

/** Gabriel's existing Drive: "Residents " → "Active ". */
const RESIDENTS_FOLDER_ID = "10AsKaKqjiOujGM0kV36HoNIsf_8-eAD4";
const ACTIVE_FOLDER_ID = "1tXtx3sRmlCiHQnMYLkOWP-shk6IUaD8T";
const DISCHARGED_FOLDER_ID = "1dzkUcwtBDhedvTfJPa8z4ya2S2V_JHJ3";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

type DriveFile = { id: string; name: string; webViewLink?: string; mimeType?: string };

function clientId() {
  return env("GOOGLE_MAIL_CLIENT_ID") || env("GMAIL_API_CLIENT_ID");
}

function clientSecret() {
  return env("GOOGLE_MAIL_CLIENT_SECRET") || env("GMAIL_API_CLIENT_SECRET");
}

const DRIVE_STATE_COOKIE = "wh_drive_oauth";
const CANONICAL_DRIVE_REDIRECT = "https://tours.wholesomehavensd.com/api/intake/google/callback";

export function intakePublicOrigin(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const hostHeader = (forwarded || new URL(request.url).host || "").trim();
  const name = hostHeader.toLowerCase().split(":")[0] ?? "";
  if (name === "localhost" || name === "127.0.0.1" || name === "[::1]") return `http://${hostHeader}`;
  if (name.endsWith(".grok-sandbox.com")) {
    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
    return `${proto}://${name}`;
  }
  if (
    name === "tours.wholesomehavensd.com" ||
    name === "welcome.wholesomehavensd.com" ||
    name.endsWith(".up.railway.app")
  ) {
    return `https://${name}`;
  }
  return SITE.tourAppUrl;
}

export function newDriveOauthState(): string {
  return randomBytes(24).toString("base64url");
}

export function driveOauthStateCookie(state: string, redirectUri: string, secure: boolean): string {
  const packed = `${state}.${Buffer.from(redirectUri, "utf8").toString("base64url")}`;
  return `${DRIVE_STATE_COOKIE}=${packed}; HttpOnly; SameSite=Lax; Path=/api/intake/google; Max-Age=600${secure ? "; Secure" : ""}`;
}

export function readDriveOauthCookie(request: Request): { state: string; redirectUri: string } | null {
  const cookie = request.headers.get("cookie") ?? "";
  const part = cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${DRIVE_STATE_COOKIE}=`));
  const raw = part ? decodeURIComponent(part.slice(DRIVE_STATE_COOKIE.length + 1)) : "";
  const dot = raw.indexOf(".");
  if (dot < 8) return null;
  const state = raw.slice(0, dot);
  let redirectUri = "";
  try {
    redirectUri = Buffer.from(raw.slice(dot + 1), "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!isAllowedDriveRedirect(redirectUri)) return null;
  return { state, redirectUri };
}

export function clearDriveOauthStateCookie(secure: boolean): string {
  return `${DRIVE_STATE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/intake/google; Max-Age=0${secure ? "; Secure" : ""}`;
}

/** Only Wholesome Haven staff may start or finish the Drive connection. Preview (no database) allows the signed-in preview user. */
export async function intakeDriveAdminDenied(_request: Request): Promise<Response | null> {
  const { getSessionUser } = await import("./auth/verify.server");
  const user = await getSessionUser();
  if (!user) {
    return new Response("Sign in on the tour desk as admin@wholesomehavensd.com, then connect Google Drive.", { status: 401 });
  }
  if (!process.env.DATABASE_URL?.trim()) return null;
  const email = (user.email ?? "").trim().toLowerCase();
  if (email === SITE.adminEmail.toLowerCase() || email.endsWith("@wholesomehavensd.com")) return null;
  return new Response("Only a Wholesome Haven administrator can connect Google Drive.", { status: 403 });
}

export function intakeDriveConfigured(): boolean {
  return Boolean(clientId() && clientSecret());
}

export function intakeDriveRedirectUri(origin: string): string {
  const base = origin.replace(/\/+$/, "");
  let host = "";
  let protocol = "";
  try {
    const url = new URL(base);
    host = url.hostname.toLowerCase();
    protocol = url.protocol;
  } catch {
    return CANONICAL_DRIVE_REDIRECT;
  }
  const local = protocol === "http:" && (host === "localhost" || host === "127.0.0.1" || host === "[::1]");
  const sandbox = protocol === "https:" && host.endsWith(".grok-sandbox.com");
  if (local || sandbox) return `${base}/api/intake/google/callback`;
  return CANONICAL_DRIVE_REDIRECT;
}

function isAllowedDriveRedirect(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.pathname !== "/api/intake/google/callback" || url.search || url.hash) return false;
    const host = url.hostname.toLowerCase();
    if (url.protocol === "https:" && (host === "tours.wholesomehavensd.com" || host === "welcome.wholesomehavensd.com" || host.endsWith(".up.railway.app") || host.endsWith(".grok-sandbox.com"))) {
      return true;
    }
    return url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1");
  } catch {
    return false;
  }
}

export function intakeDriveAuthUrl(origin: string, state: string): string {
  const id = clientId();
  if (!id) throw new Error("Google Drive is not configured on this server yet.");
  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: intakeDriveRedirectUri(origin),
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    login_hint: SITE.adminEmail,
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function intakeDriveConnected(): Promise<boolean> {
  if (env("GOOGLE_DRIVE_REFRESH_TOKEN")) return true;
  try {
    const sql = await getSql();
    const rows = await sql<{ refresh_token: string }>`select refresh_token from drive_oauth where id = 1`;
    return Boolean(rows[0]?.refresh_token);
  } catch {
    return false;
  }
}

export async function saveIntakeDriveRefreshToken(refreshToken: string, mailbox?: string) {
  const sql = await getSql();
  await sql`
    insert into drive_oauth (id, refresh_token, mailbox, updated_at)
    values (1, ${refreshToken}, ${mailbox ?? SITE.adminEmail}, now())
    on conflict (id) do update set
      refresh_token = excluded.refresh_token,
      mailbox = excluded.mailbox,
      updated_at = now()
  `;
}

export async function exchangeIntakeDriveCode(code: string, redirectUri: string) {
  const id = clientId();
  const secret = clientSecret();
  if (!id || !secret) throw new Error("Google Drive credentials are not set on this server.");
  if (!isAllowedDriveRedirect(redirectUri)) {
    throw new Error("The Google return address for this sign-in was not one we started. Tap Connect Google Drive again.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: id,
      client_secret: secret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const raw = await response.text();
  let json: { refresh_token?: string; access_token?: string; error?: string; error_description?: string } = {};
  try {
    json = JSON.parse(raw) as typeof json;
  } catch {
    json = {};
  }
  if (!response.ok) {
    console.error("[intake-drive] Google token exchange failed", {
      status: response.status,
      redirectUri,
      error: json.error ?? null,
      error_description: json.error_description ?? null,
      body: raw.slice(0, 500),
    });
    const detail = [json.error, json.error_description].filter(Boolean).join(": ") || raw.slice(0, 180) || `HTTP ${response.status}`;
    throw new Error(
      `Google refused the sign-in (${detail}). The approval code can only be used once, so go back and tap Connect Google Drive again. Return address: ${redirectUri}`,
    );
  }
  if (!json.refresh_token) {
    console.error("[intake-drive] Google token exchange returned no refresh token", { redirectUri, keys: Object.keys(json) });
    throw new Error("Google did not return a Drive refresh token. Remove the app's Drive access in the Google account and connect again.");
  }
  await saveIntakeDriveRefreshToken(json.refresh_token);
  if (json.access_token) await keepSharedMailboxToken(json.access_token, json.refresh_token);
  console.info("[intake-drive] Google Drive connected", { redirectUri });
}

async function keepSharedMailboxToken(accessToken: string, refreshToken: string) {
  try {
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    const info = (await infoRes.json()) as { scope?: string };
    const scope = info.scope ?? "";
    if (!scope.includes("gmail.send") && !scope.includes("calendar.events")) return;
    const { saveGmailRefreshToken } = await import("./mail.server");
    await saveGmailRefreshToken(refreshToken);
  } catch (err) {
    console.error("[intake-drive] shared mailbox token was not updated", err);
  }
}

async function refreshToken(): Promise<string | null> {
  const fromEnv = env("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (fromEnv) return fromEnv;
  try {
    const sql = await getSql();
    const rows = await sql<{ refresh_token: string }>`select refresh_token from drive_oauth where id = 1`;
    return rows[0]?.refresh_token ?? null;
  } catch {
    return null;
  }
}

async function accessToken(): Promise<string> {
  const id = clientId();
  const secret = clientSecret();
  const token = await refreshToken();
  if (!id || !secret || !token) throw new Error("Google Drive is not connected yet.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      refresh_token: token,
      grant_type: "refresh_token",
    }),
  });
  const json = (await response.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || "Could not refresh Google Drive access.");
  }
  return json.access_token;
}

function normName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function driveGet(token: string, url: string): Promise<Response> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw new Error(`Google Drive request failed (${response.status}).`);
  }
  return response;
}

async function listChildFolders(token: string, parentId: string): Promise<DriveFile[]> {
  const search = new URL("https://www.googleapis.com/drive/v3/files");
  search.searchParams.set(
    "q",
    `'${escapeQuery(parentId)}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  search.searchParams.set("fields", "files(id,name,webViewLink)");
  search.searchParams.set("pageSize", "200");
  search.searchParams.set("supportsAllDrives", "true");
  search.searchParams.set("includeItemsFromAllDrives", "true");
  const payload = (await (await driveGet(token, search.toString())).json()) as { files?: DriveFile[] };
  return payload.files ?? [];
}

async function createFolder(token: string, parentId: string, name: string): Promise<DriveFile> {
  const response = await fetch("https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink&supportsAllDrives=true", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: [parentId],
    }),
  });
  const created = (await response.json()) as DriveFile & { error?: { message?: string } };
  if (!response.ok || !created.id) {
    throw new Error(created.error?.message || "Google Drive did not create the resident folder.");
  }
  return created;
}

export async function findOrCreateResidentFolder(token: string, residentName: string): Promise<DriveFile & { created: boolean }> {
  const wanted = normName(residentName);
  if (!wanted) throw new Error("A resident name is required before filing to Drive.");
  for (const parentId of [ACTIVE_FOLDER_ID, DISCHARGED_FOLDER_ID, RESIDENTS_FOLDER_ID]) {
    const folders = await listChildFolders(token, parentId);
    const existing = folders.find((folder) => normName(folder.name) === wanted);
    if (existing) return { ...existing, created: false };
  }
  const created = await createFolder(token, ACTIVE_FOLDER_ID, residentName.trim());
  return { ...created, created: true };
}

export async function uploadDriveFile(
  token: string,
  folderId: string,
  fileName: string,
  mime: string,
  bytes: Buffer,
): Promise<void> {
  const boundary = `whintake${Date.now()}`;
  const meta = JSON.stringify({ name: fileName, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: ${mime || "application/octet-stream"}\r\n\r\n`,
    ),
    bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Could not upload ${fileName} (${response.status}). ${detail}`);
  }
}

export async function driveAccessToken(): Promise<string> {
  return accessToken();
}
