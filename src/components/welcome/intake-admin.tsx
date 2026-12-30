import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, FolderOpen } from "lucide-react";
import { RedirectToSignIn, UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  getIntake,
  getIntakeDriveStatus,
  getIntakeFile,
  listIntakes,
  retryIntakeDrive,
} from "@/lib/intake.functions";
import { Button } from "@/components/ui/button";

type Row = {
  id: number;
  resident_name: string;
  preferred_name: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  drive_status: string;
  drive_folder_url: string | null;
  created_at: string;
};

type Detail = Awaited<ReturnType<typeof getIntake>>;

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
}

function driveLabel(status: string) {
  if (status === "filed") return "Filed in Drive";
  if (status === "needs_connect") return "Needs Drive connect";
  if (status === "error") return "Drive needs a retry";
  if (status === "pending") return "Saving to Drive";
  return status;
}

export function IntakeAdmin() {
  const { user, isPending } = useCurrentUserState();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drive, setDrive] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<{ src: string; name: string } | null>(null);

  async function refresh() {
    const [list, status] = await Promise.all([listIntakes(), getIntakeDriveStatus()]);
    setRows(list);
    setDrive(status);
  }

  useEffect(() => {
    if (isPending || !user) return;
    let cancelled = false;
    refresh()
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open the intake records.");
      });
    return () => {
      cancelled = true;
    };
  }, [isPending, user]);

  async function open(id: number) {
    setOpenId(id);
    setDetail(null);
    setPhoto(null);
    setError(null);
    try {
      const next = await getIntake({ data: { id } });
      setDetail(next);
      const picture = next?.files.find((file) => file.kind === "resident_photo");
      if (picture) {
        const file = await getIntakeFile({ data: { id: picture.id } });
        if (file) setPhoto({ src: `data:${file.mime};base64,${file.base64}`, name: file.name });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that intake.");
    }
  }

  async function download(id: number) {
    const file = await getIntakeFile({ data: { id } });
    if (!file) return;
    const link = document.createElement("a");
    link.href = `data:${file.mime};base64,${file.base64}`;
    link.download = file.name;
    link.click();
  }

  async function retry(id: number) {
    setBusy(true);
    setError(null);
    try {
      await retryIntakeDrive({ data: { id } });
      await open(id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not file this to Drive.");
    } finally {
      setBusy(false);
    }
  }

  if (!isPending && !user) return <RedirectToSignIn />;

  return (
    <main className="min-h-screen bg-bg text-fg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs tracking-[0.16em] text-primary uppercase">Wholesome Haven</p>
            <h1 className="font-display text-2xl">Family intakes</h1>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/" className="text-sm text-muted underline-offset-4 hover:underline">Tours</Link>
            <UserButton />
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 py-6 lg:grid-cols-[18rem_1fr]">
        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-4 text-sm">
            <p className="font-medium">Google Drive</p>
            <p className="mt-1 text-muted">
              {drive == null
                ? "Checking…"
                : drive.connected
                  ? "Connected. New intakes file under Residents / Active / the resident's name."
                  : drive.configured
                    ? "Not connected yet. Connect once as admin@wholesomehavensd.com."
                    : "The server does not have Google credentials yet, so filing waits until they are added."}
            </p>
            {drive?.configured && !drive.connected ? (
              <a href="/api/intake/google/connect" className="mt-3 inline-flex h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
                Connect Google Drive
              </a>
            ) : null}
          </div>
          <div className="space-y-2">
            {rows == null ? <p className="text-sm text-muted">Loading records…</p> : null}
            {rows?.length === 0 ? <p className="text-sm text-muted">No family intakes yet.</p> : null}
            {rows?.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => open(row.id)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-left"
              >
                <span className="block font-medium">{row.resident_name}</span>
                <span className="mt-1 block text-xs text-muted">
                  {when(String(row.created_at))} · {driveLabel(row.drive_status)}
                </span>
              </button>
            ))}
          </div>
        </aside>
        <section className="min-w-0">
          {error ? <p className="mb-4 text-sm text-danger">{error}</p> : null}
          {!openId ? <p className="text-sm text-muted">Choose a family to review the answers and documents.</p> : null}
          {openId && !detail ? <p className="text-sm text-muted">Opening…</p> : null}
          {detail ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-3xl">{detail.residentName}</h2>
                  <p className="text-sm text-muted">{when(detail.createdAt)} · {driveLabel(detail.driveStatus)}</p>
                  {detail.driveError ? <p className="mt-2 max-w-xl text-sm text-danger">{detail.driveError}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.driveFolderUrl ? (
                    <a href={detail.driveFolderUrl} target="_blank" rel="noreferrer">
                      <Button type="button" variant="secondary"><FolderOpen className="size-4" />Open Drive folder</Button>
                    </a>
                  ) : (
                    <Button type="button" variant="secondary" disabled={busy} onClick={() => retry(detail.id)}>
                      {busy ? "Filing…" : "File to Drive"}
                    </Button>
                  )}
                </div>
              </div>
              {photo ? (
                <div className="rounded-xl border border-border bg-surface p-4">
                  <h3 className="font-medium">Photo of your loved one</h3>
                  <img src={photo.src} alt="Photo of your loved one" className="mt-3 max-h-96 rounded-lg object-contain" />
                  <button type="button" className="mt-3 inline-flex min-h-11 items-center gap-1 text-sm text-primary" onClick={() => {
                    const link = document.createElement("a");
                    link.href = photo.src;
                    link.download = photo.name || "Photo of your loved one.jpg";
                    link.click();
                  }}>
                    <Download className="size-4" />Download photo
                  </button>
                </div>
              ) : null}
              {detail.files.filter((file) => file.kind !== "resident_photo").length ? (
                <div className="rounded-xl border border-border bg-surface p-4">
                  <h3 className="font-medium">Uploaded documents</h3>
                  <div className="mt-3 flex flex-col gap-2">
                    {detail.files.filter((file) => file.kind !== "resident_photo").map((file) => (
                      <button key={file.id} type="button" className="flex min-h-11 items-center justify-between gap-3 text-left text-sm" onClick={() => download(file.id)}>
                        <span>{file.file_name}</span>
                        <span className="inline-flex items-center gap-1 text-primary"><Download className="size-4" />Download</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {detail.sections.map((section) => (
                <article key={section.title} className="rounded-xl border border-border bg-surface p-4">
                  <h3 className="font-display text-xl">{section.title}</h3>
                  {section.note ? <p className="mt-1 text-xs text-muted">{section.note}</p> : null}
                  <dl className="mt-3 space-y-3">
                    {section.rows.map((row) => (
                      <div key={row.label}>
                        <dt className="text-xs text-muted">{row.label}</dt>
                        <dd className="whitespace-pre-wrap text-sm">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
