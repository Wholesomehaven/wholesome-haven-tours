import { useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Check, ChevronLeft, ChevronRight, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { submitIntake } from "@/lib/intake.functions";
import {
  emptyFiles,
  emptyIntake,
  type CareLevel,
  type IntakeAnswers,
  type IntakeFiles,
  type Tri,
  type UploadPayload,
} from "@/lib/intake-model";
import { SITE } from "@/lib/site";
import { cn } from "@/lib/utils";

const STEPS = [
  "About your loved one",
  "Family & contacts",
  "Doctors & insurance",
  "Legal documents",
  "Everyday care",
  "Memory & joy",
  "Belongings",
  "Anything else",
] as const;

type Stage = "welcome" | "form" | "review" | "thanks";

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      resolve(value.slice(value.indexOf(",") + 1));
    };
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

async function compressImage(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Please use a JPG, PNG, or PDF."));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare that photo.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
    if (!blob) throw new Error("Could not prepare that photo.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function readUpload(file: File): Promise<UploadPayload> {
  const pdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (pdf) {
    if (file.size > 6_000_000) throw new Error("Please use a PDF under 6 MB.");
    return { name: file.name, mime: "application/pdf", base64: await fileToBase64(file) };
  }
  if (!file.type.startsWith("image/")) throw new Error("Please use a photo or a PDF.");
  const blob = await compressImage(file);
  return {
    name: file.name.replace(/\.\w+$/, "") + ".jpg",
    mime: "image/jpeg",
    base64: await fileToBase64(blob),
  };
}

function isHeic(file: File) {
  const name = file.name.toLowerCase();
  return file.type === "image/heic" || file.type === "image/heif" || name.endsWith(".heic") || name.endsWith(".heif");
}

async function readResidentPhoto(file: File): Promise<UploadPayload> {
  if (file.size > 25_000_000) throw new Error("That photo is too large. Please choose one under 25 MB.");
  const allowed = file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp" || isHeic(file);
  if (!allowed) throw new Error("Please use a JPG, PNG, or HEIC photo.");
  let source: Blob = file;
  if (isHeic(file)) {
    try {
      const heic2any = (await import("heic2any")).default;
      const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.82 });
      const blob = Array.isArray(converted) ? converted[0] : converted;
      if (!blob) throw new Error("empty");
      source = blob;
    } catch {
      throw new Error("Could not read that HEIC photo. Please try a JPG or PNG.");
    }
  }
  const jpeg = await compressImage(source);
  return {
    name: "Photo of your loved one.jpg",
    mime: "image/jpeg",
    base64: await fileToBase64(jpeg),
  };
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-xl text-fg">{title}</h3>
        {hint ? <p className="text-xs text-muted">{hint}</p> : null}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-fg">{label}</span>
      {hint ? <span className="mb-1.5 block text-xs text-muted">{hint}</span> : null}
      {children}
    </label>
  );
}

function Choice({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string | string[];
  onChange: (next: string | string[]) => void;
}) {
  const many = Array.isArray(value);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = many ? value.includes(option.id) : value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => {
              if (many) {
                const current = value as string[];
                onChange(on ? current.filter((id) => id !== option.id) : [...current, option.id]);
              } else {
                onChange(on ? "" : option.id);
              }
            }}
            className={cn(
              "inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-left text-sm",
              on ? "border-primary bg-primary/10 text-fg" : "border-border bg-bg text-fg",
            )}
          >
            <span
              className={cn(
                "grid size-4 shrink-0 place-items-center rounded-sm border",
                on ? "border-primary bg-primary text-primary-fg" : "border-muted bg-surface",
              )}
            >
              {on ? <Check className="size-3" /> : null}
            </span>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function UploadButton({
  label,
  file,
  multiple,
  onFiles,
}: {
  label: string;
  file?: UploadPayload | null;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border border-dashed border-primary/40 bg-bg px-3 py-2 text-sm">
      <span>
        <span className="block font-medium text-fg">{label}</span>
        <span className="text-xs text-muted">{file ? file.name : "Camera or file · photo or PDF"}</span>
      </span>
      <span className="shrink-0 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-fg">Add</span>
      <input
        type="file"
        accept="image/*,.pdf,application/pdf"
        multiple={multiple}
        className="sr-only"
        onChange={(event) => {
          const list = event.target.files ? [...event.target.files] : [];
          event.target.value = "";
          if (list.length) onFiles(list);
        }}
      />
    </label>
  );
}

const TRI = [
  { id: "yes", label: "Yes, will provide a copy" },
  { id: "in_progress", label: "In progress" },
  { id: "no", label: "No" },
];

const CARE = [
  { id: "independent", label: "Independent" },
  { id: "reminders", label: "Reminders" },
  { id: "hands_on", label: "Hands-on help" },
];

export function WelcomePage() {
  const [stage, setStage] = useState<Stage>("welcome");
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<IntakeAnswers>(() => emptyIntake());
  const [files, setFiles] = useState<IntakeFiles>(() => emptyFiles());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [thanksName, setThanksName] = useState("");
  const [honeypot, setHoneypot] = useState("");

  const patch = (next: Partial<IntakeAnswers>) => setForm((current) => ({ ...current, ...next }));
  const resident = form.resident;

  const progress = useMemo(() => Math.round(((step + (stage === "review" ? 1 : 0)) / STEPS.length) * 100), [step, stage]);

  async function addFiles(kind: "idFront" | "idBack" | "polstFront" | "polstBack" | "ahcd", picked: File[]) {
    setError(null);
    try {
      const uploads = await Promise.all(picked.map(readUpload));
      setFiles((current) => {
        if (kind === "ahcd") return { ...current, ahcd: [...current.ahcd, ...uploads].slice(0, 8) };
        return { ...current, [kind]: uploads[0] ?? null };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that file.");
    }
  }

  async function addResidentPhoto(picked: File[]) {
    const file = picked[0];
    if (!file) return;
    setError(null);
    try {
      const upload = await readResidentPhoto(file);
      setFiles((current) => ({ ...current, residentPhoto: upload }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add that photo.");
    }
  }

  function goNext() {
    setError(null);
    if (step === 0 && !resident.legalName.trim()) {
      setError("Please add your loved one's full legal name.");
      return;
    }
    if (step === 0 && !resident.ssnPreferInPerson) {
      const digits = resident.ssn.replace(/\D/g, "");
      if (digits && digits.length !== 9) {
        setError("Social Security number should be 9 digits, or leave it blank and choose “Prefer to share in person.”");
        return;
      }
    }
    if (step === STEPS.length - 1) {
      if (!form.completedBy.name.trim() || (!form.completedBy.phone.trim() && !form.completedBy.email.trim())) {
        setError("Please add your name and a phone number or email.");
        return;
      }
      setStage("review");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setStep((current) => current + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onSubmit() {
    setBusy(true);
    setError(null);
    try {
      const result = await submitIntake({ data: { answers: form, files, companyWebsite: honeypot } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setThanksName(result.residentName || form.resident.preferredName || form.resident.legalName);
      setStage("thanks");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We couldn't send the form. Please try again, or call us and we'll take it down together.");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "welcome") {
    return (
      <main className="min-h-screen bg-bg text-fg">
        <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
          <p className="text-xs tracking-[0.18em] text-primary uppercase">Welcome to our home</p>
          <h1 className="mt-2 font-display text-4xl leading-tight sm:text-5xl">Wholesome Haven Senior Living</h1>
          <figure className="mt-6 overflow-hidden rounded-2xl border border-border bg-surface">
            <img
              src="/images/welcome-family.jpg"
              alt="Gabriel, Breanne, and their daughter smiling in front of the Wholesome Haven home"
              className="aspect-[4/5] w-full object-cover object-top sm:aspect-[16/10]"
            />
          </figure>
          <p className="mt-6 font-display text-3xl leading-tight">Wellness-Centered Care for a Life Well Lived</p>
          <p className="mt-3 text-lg text-muted">
            A holistic approach to senior living that nurtures mind, body, and spirit in a peaceful home environment.
          </p>
          <p className="mt-4 text-base leading-relaxed">
            Please fill out this form to provide the best care possible for your loved one and to stay in compliance with State Regulations.
          </p>
          <div className="mt-5 rounded-xl border border-border bg-surface p-4 text-sm leading-relaxed text-muted">
            Sharing a little about your loved one helps us prepare the California admission paperwork ahead of time, so move-in day can feel calm.
            Please don't worry about medical diagnoses, medication lists, or clinical details. We receive those from the doctor on the Physician's Report (LIC 602A).
          </div>
          <Button className="mt-6 w-full sm:w-auto" size="lg" onClick={() => setStage("form")}>
            Begin the questionnaire
            <ChevronRight className="size-4" />
          </Button>
          <p className="mt-6 text-sm text-muted">
            {SITE.address}
            <br />
            <a className="underline-offset-4 hover:underline" href={SITE.phoneHref}>{SITE.phone}</a>
            {" · "}
            <a className="underline-offset-4 hover:underline" href={SITE.emailHref}>{SITE.email}</a>
            <br />
            CA RCFE License #374605049
          </p>
        </div>
      </main>
    );
  }

  if (stage === "thanks") {
    return (
      <main className="grid min-h-screen place-items-center bg-bg px-4 py-10 text-fg">
        <div className="max-w-lg text-center">
          <p className="text-xs tracking-[0.18em] text-primary uppercase">Received</p>
          <h1 className="mt-2 font-display text-4xl">Thank you</h1>
          <p className="mt-4 text-lg leading-relaxed">
            We have {thanksName ? `${thanksName}'s` : "your"} family intake. We'll use it to get to know your loved one and to prepare the admission paperwork for you to review and sign.
          </p>
          <p className="mt-3 text-sm text-muted">
            Questions in the meantime? Call {SITE.phone} or email {SITE.email}.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-bg pb-28 text-fg">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.16em] text-primary uppercase">Family intake</p>
            <h1 className="font-display text-2xl">{stage === "review" ? "Review and send" : STEPS[step]}</h1>
          </div>
          <p className="text-sm text-muted">{stage === "review" ? "Last step" : `${step + 1} of ${STEPS.length}`}</p>
        </div>
        <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-bg-warm">
          <div className="h-full bg-primary transition-all" style={{ width: `${stage === "review" ? 100 : progress}%` }} />
        </div>
        <div className="space-y-4">
          {stage === "form" && step === 0 ? <About form={form} files={files} patch={patch} addFiles={addFiles} setFiles={setFiles} /> : null}
          {stage === "form" && step === 1 ? <Family form={form} patch={patch} /> : null}
          {stage === "form" && step === 2 ? <Practical form={form} patch={patch} /> : null}
          {stage === "form" && step === 3 ? <Legal form={form} files={files} patch={patch} addFiles={addFiles} setFiles={setFiles} /> : null}
          {stage === "form" && step === 4 ? <Daily form={form} patch={patch} /> : null}
          {stage === "form" && step === 5 ? <Joy form={form} patch={patch} /> : null}
          {stage === "form" && step === 6 ? <Belongings form={form} patch={patch} /> : null}
          {stage === "form" && step === 7 ? <Close form={form} patch={patch} /> : null}
          {stage === "review" ? (
            <>
              <Review form={form} files={files} />
              <Card title="Photo of your loved one" hint="Optional">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-3">
                    <p className="text-sm leading-relaxed">Please provide a picture of your loved one so we can hang it on our resident wall.</p>
                    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md border border-dashed border-primary/40 bg-bg px-3 py-2 text-sm">
                      <span>
                        <span className="block font-medium text-fg">{files.residentPhoto ? "Photo added" : "Add a photo"}</span>
                        <span className="text-xs text-muted">Camera or photo library · JPG, PNG, or HEIC</span>
                      </span>
                      <span className="shrink-0 rounded-md bg-primary px-3 py-2 text-xs font-medium text-primary-fg">Add</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif"
                        className="sr-only"
                        onChange={(event) => {
                          const list = event.target.files ? [...event.target.files] : [];
                          event.target.value = "";
                          if (list.length) void addResidentPhoto(list);
                        }}
                      />
                    </label>
                    {files.residentPhoto ? (
                      <div className="flex items-start gap-3">
                        <img
                          src={`data:image/jpeg;base64,${files.residentPhoto.base64}`}
                          alt="Photo of your loved one"
                          className="h-28 w-28 rounded-lg object-cover"
                        />
                        <button type="button" className="text-sm underline" onClick={() => setFiles((current) => ({ ...current, residentPhoto: null }))}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <figure className="w-28 shrink-0 sm:w-32">
                    <img
                      src="/images/resident-wall.jpg"
                      alt="Framed portraits of residents hanging on the hallway wall"
                      className="aspect-[3/4] w-full rounded-lg border border-border object-cover object-right"
                    />
                    <figcaption className="mt-1 text-[11px] leading-snug text-muted">Example on our resident wall</figcaption>
                  </figure>
                </div>
              </Card>
            </>
          ) : null}
        </div>
        {error ? <p className="mt-4 text-sm text-danger">{error}</p> : null}
        <label className="sr-only">
          Company website
          <input value={honeypot} onChange={(event) => setHoneypot(event.target.value)} tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl gap-2">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            onClick={() => {
              setError(null);
              if (stage === "review") setStage("form");
              else if (step === 0) setStage("welcome");
              else setStep((current) => current - 1);
            }}
          >
            <ChevronLeft className="size-4" />
            Back
          </Button>
          {stage === "review" ? (
            <Button type="button" className="flex-[1.4]" disabled={busy} onClick={onSubmit}>
              {busy ? "Sending…" : "Submit intake"}
            </Button>
          ) : (
            <Button type="button" className="flex-[1.4]" onClick={goNext}>
              Continue
              <ChevronRight className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}

function About({
  form,
  files,
  patch,
  addFiles,
  setFiles,
}: {
  form: IntakeAnswers;
  files: IntakeFiles;
  patch: (next: Partial<IntakeAnswers>) => void;
  addFiles: (kind: "idFront" | "idBack" | "polstFront" | "polstBack" | "ahcd", files: File[]) => void;
  setFiles: Dispatch<SetStateAction<IntakeFiles>>;
}) {
  const r = form.resident;
  const set = (next: Partial<IntakeAnswers["resident"]>) => patch({ resident: { ...r, ...next } });
  return (
    <Card title="About your loved one" hint="For LIC 601, LIC 604A">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full legal name">
          <Input value={r.legalName} onChange={(event) => set({ legalName: event.target.value })} autoComplete="name" />
        </Field>
        <Field label="Preferred name / nickname">
          <Input value={r.preferredName} onChange={(event) => set({ preferredName: event.target.value })} />
        </Field>
        <Field label="Date of birth">
          <Input type="date" value={r.dob} onChange={(event) => set({ dob: event.target.value })} />
        </Field>
        <Field label="Gender">
          <Input value={r.gender} onChange={(event) => set({ gender: event.target.value })} />
        </Field>
        <Field label="Target move-in date">
          <Input type="date" value={r.moveInDate} onChange={(event) => set({ moveInDate: event.target.value })} />
        </Field>
      </div>
      <Field label="Marital status">
        <Choice
          options={[
            { id: "married", label: "Married" },
            { id: "widowed", label: "Widowed" },
            { id: "divorced", label: "Divorced" },
            { id: "single", label: "Single" },
            { id: "other", label: "Other" },
          ]}
          value={r.maritalStatus}
          onChange={(value) => set({ maritalStatus: String(value) })}
        />
      </Field>
      {r.maritalStatus === "other" ? (
        <Field label="Other marital status">
          <Input value={r.maritalOther} onChange={(event) => set({ maritalOther: event.target.value })} />
        </Field>
      ) : null}
      <Field label="Current / previous home address" hint="Street, city, state, ZIP">
        <Input value={r.address} onChange={(event) => set({ address: event.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Primary language(s) spoken">
          <Input value={r.languages} onChange={(event) => set({ languages: event.target.value })} />
        </Field>
        <Field label="Religion / faith / spiritual practices" hint="Optional">
          <Input value={r.faith} onChange={(event) => set({ faith: event.target.value })} />
        </Field>
      </div>
      <Field label="Church or clergy name and phone" hint="Optional">
        <Input value={r.clergy} onChange={(event) => set({ clergy: event.target.value })} />
      </Field>
      <div className="rounded-lg border border-border bg-bg p-3">
        <p className="text-sm font-medium">Social Security number <span className="font-normal text-muted">(optional, never required)</span></p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          California's admission form (LIC 601) asks for it. You may enter it here or share it privately at move-in. It is stored only for the administrators and is not shown on the confirmation screen.
        </p>
        <Input
          className="mt-3"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Optional"
          value={r.ssn}
          disabled={r.ssnPreferInPerson}
          onChange={(event) => set({ ssn: event.target.value })}
        />
        <label className="mt-3 flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={r.ssnPreferInPerson}
            onChange={(event) => set({ ssnPreferInPerson: event.target.checked, ssn: event.target.checked ? "" : r.ssn })}
          />
          Prefer to share in person
        </label>
      </div>
      <Field label="Does the resident have an identification card?">
        <Choice
          options={[
            { id: "yes", label: "Yes" },
            { id: "no", label: "No" },
            { id: "unsure", label: "Not sure" },
          ]}
          value={r.hasIdCard}
          onChange={(value) => set({ hasIdCard: value as IntakeAnswers["resident"]["hasIdCard"] })}
        />
      </Field>
      {r.hasIdCard === "yes" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <UploadButton label="ID card, front" file={files.idFront} onFiles={(picked) => addFiles("idFront", picked)} />
          <div className="space-y-2">
            <UploadButton label="ID card, back" file={files.idBack} onFiles={(picked) => addFiles("idBack", picked)} />
            {(files.idFront || files.idBack) ? (
              <button type="button" className="text-xs text-muted underline" onClick={() => setFiles((current) => ({ ...current, idFront: null, idBack: null }))}>
                Remove ID photos
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function Family({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  const setPerson = (key: "emergency1" | "emergency2", next: Partial<IntakeAnswers["emergency1"]>) =>
    patch({ [key]: { ...form[key], ...next } });
  return (
    <>
      <Card title="Primary responsible party" hint="Primary family contact for care and agreements">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <Input value={form.responsible.name} onChange={(event) => patch({ responsible: { ...form.responsible, name: event.target.value } })} />
          </Field>
          <Field label="Relationship to resident">
            <Input value={form.responsible.relationship} onChange={(event) => patch({ responsible: { ...form.responsible, relationship: event.target.value } })} />
          </Field>
        </div>
        <Field label="Mailing address" hint="Street, city, state, ZIP">
          <Input value={form.responsible.address} onChange={(event) => patch({ responsible: { ...form.responsible, address: event.target.value } })} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Cell phone">
            <Input value={form.responsible.cell} onChange={(event) => patch({ responsible: { ...form.responsible, cell: event.target.value } })} />
          </Field>
          <Field label="Home / work phone">
            <Input value={form.responsible.otherPhone} onChange={(event) => patch({ responsible: { ...form.responsible, otherPhone: event.target.value } })} />
          </Field>
          <Field label="Email address">
            <Input type="email" value={form.responsible.email} onChange={(event) => patch({ responsible: { ...form.responsible, email: event.target.value } })} />
          </Field>
        </div>
      </Card>
      {(["emergency1", "emergency2"] as const).map((key, index) => (
        <Card key={key} title={`Emergency contact ${index + 1}`}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Full name">
              <Input value={form[key].name} onChange={(event) => setPerson(key, { name: event.target.value })} />
            </Field>
            <Field label="Relationship">
              <Input value={form[key].relationship} onChange={(event) => setPerson(key, { relationship: event.target.value })} />
            </Field>
            <Field label="Best phone">
              <Input value={form[key].phone} onChange={(event) => setPerson(key, { phone: event.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address">
              <Input value={form[key].address} onChange={(event) => setPerson(key, { address: event.target.value })} />
            </Field>
            <Field label="Email address">
              <Input value={form[key].email} onChange={(event) => setPerson(key, { email: event.target.value })} />
            </Field>
          </div>
        </Card>
      ))}
      <Card title="Other relatives or close friends" hint="Optional">
        {form.relatives.map((person, index) => (
          <div key={index} className="grid gap-4 sm:grid-cols-3">
            <Field label="Name">
              <Input
                value={person.name}
                onChange={(event) => {
                  const relatives = form.relatives.slice();
                  relatives[index] = { ...person, name: event.target.value };
                  patch({ relatives });
                }}
              />
            </Field>
            <Field label="Relationship">
              <Input
                value={person.relationship}
                onChange={(event) => {
                  const relatives = form.relatives.slice();
                  relatives[index] = { ...person, relationship: event.target.value };
                  patch({ relatives });
                }}
              />
            </Field>
            <Field label="Phone">
              <Input
                value={person.phone}
                onChange={(event) => {
                  const relatives = form.relatives.slice();
                  relatives[index] = { ...person, phone: event.target.value };
                  patch({ relatives });
                }}
              />
            </Field>
          </div>
        ))}
      </Card>
      <Card title="Medical updates and unexpected absence" hint="LIC 605A and the absentee plan">
        <Field label="Who may receive medical updates and speak with care staff and doctors?">
          <Choice
            options={[
              { id: "same", label: "Same as the responsible party and emergency contacts" },
              { id: "specific", label: "Only specific people" },
            ]}
            value={form.medicalRelease}
            onChange={(value) => patch({ medicalRelease: value as IntakeAnswers["medicalRelease"] })}
          />
        </Field>
        {form.medicalRelease === "specific" ? (
          <Field label="Names of people who may receive medical updates">
            <Textarea value={form.medicalReleaseNames} onChange={(event) => patch({ medicalReleaseNames: event.target.value })} />
          </Field>
        ) : null}
        <p className="text-sm text-muted">If your loved one is ever unexpectedly absent, who should we call first and second, after 911 if needed?</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="1st call, name and relationship">
            <Input value={form.absence1.name} onChange={(event) => patch({ absence1: { ...form.absence1, name: event.target.value } })} />
          </Field>
          <Field label="Phone">
            <Input value={form.absence1.phone} onChange={(event) => patch({ absence1: { ...form.absence1, phone: event.target.value } })} />
          </Field>
          <Field label="2nd call, name and relationship">
            <Input value={form.absence2.name} onChange={(event) => patch({ absence2: { ...form.absence2, name: event.target.value } })} />
          </Field>
          <Field label="Phone">
            <Input value={form.absence2.phone} onChange={(event) => patch({ absence2: { ...form.absence2, phone: event.target.value } })} />
          </Field>
        </div>
      </Card>
    </>
  );
}

function Practical({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  const officeFields = (
    label: string,
    key: "physician" | "dentist" | "pharmacy" | "hospice",
    detail: string,
  ) => (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label={label}>
        <Input value={form[key].name} onChange={(event) => patch({ [key]: { ...form[key], name: event.target.value } })} />
      </Field>
      <Field label={detail}>
        <Input value={form[key].detail} onChange={(event) => patch({ [key]: { ...form[key], detail: event.target.value } })} />
      </Field>
      <Field label="Phone">
        <Input value={form[key].phone} onChange={(event) => patch({ [key]: { ...form[key], phone: event.target.value } })} />
      </Field>
    </div>
  );
  return (
    <>
      <p className="text-sm text-muted">Everyday contact details help us coordinate care. Phone numbers are not always complete on the doctor's report.</p>
      <Card title="Doctors, pharmacy, and hospital" hint="For LIC 601, LIC 627C">
        {officeFields("Primary care physician", "physician", "Clinic / address")}
        {officeFields("Dentist", "dentist", "Office / address")}
        <Field label="Preferred hospital">
          <Input value={form.hospital} onChange={(event) => patch({ hospital: event.target.value })} />
        </Field>
        {officeFields("Preferred pharmacy", "pharmacy", "Location")}
        {officeFields("Hospice or home health", "hospice", "Agency, if currently enrolled")}
      </Card>
      <Card title="Insurance and billing" hint="Optional numbers help us copy cards correctly">
        <Field label="Coverage type" hint="Check all that apply">
          <Choice
            options={[
              { id: "medicare", label: "Medicare" },
              { id: "medi_cal", label: "Medi-Cal" },
              { id: "private", label: "Private / supplemental" },
              { id: "ltc", label: "Long-term care insurance" },
              { id: "private_pay", label: "Private pay only" },
            ]}
            value={form.coverage}
            onChange={(value) => patch({ coverage: value as string[] })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Insurance company">
            <Input value={form.insuranceCompany} onChange={(event) => patch({ insuranceCompany: event.target.value })} />
          </Field>
          <Field label="Insurance number" hint="Optional">
            <Input value={form.insuranceNumber} onChange={(event) => patch({ insuranceNumber: event.target.value })} autoComplete="off" />
          </Field>
          <Field label="Medicare number" hint="Optional">
            <Input value={form.medicareNumber} onChange={(event) => patch({ medicareNumber: event.target.value })} autoComplete="off" />
          </Field>
          <Field label="Billing email">
            <Input type="email" value={form.billingEmail} onChange={(event) => patch({ billingEmail: event.target.value })} />
          </Field>
        </div>
        <Field label="Preferred payment method">
          <Choice
            options={[
              { id: "check", label: "Check" },
              { id: "ach", label: "ACH / bank transfer" },
              { id: "autopay", label: "Auto-pay" },
              { id: "other", label: "Other" },
            ]}
            value={form.paymentMethod}
            onChange={(value) => patch({ paymentMethod: String(value) })}
          />
        </Field>
        {form.paymentMethod === "other" ? (
          <Field label="Other payment method">
            <Input value={form.paymentOther} onChange={(event) => patch({ paymentOther: event.target.value })} />
          </Field>
        ) : null}
      </Card>
      <Card title="Preferred mortuary / funeral arrangements" hint="Optional. Licensing asks us to record a preference if you already have one.">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={form.mortuaryNone} onChange={(event) => patch({ mortuaryNone: event.target.checked })} />
          No preference at this time
        </label>
        {form.mortuaryNone ? null : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mortuary / provider name">
              <Input value={form.mortuaryName} onChange={(event) => patch({ mortuaryName: event.target.value })} />
            </Field>
            <Field label="Phone">
              <Input value={form.mortuaryPhone} onChange={(event) => patch({ mortuaryPhone: event.target.value })} />
            </Field>
          </div>
        )}
      </Card>
    </>
  );
}

function DocRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Tri;
  onChange: (next: Tri) => void;
}) {
  return (
    <div className="border-b border-border py-3 last:border-b-0">
      <p className="mb-2 text-sm font-medium">{label}</p>
      <Choice options={TRI} value={value} onChange={(next) => onChange(next as Tri)} />
    </div>
  );
}

function Legal({
  form,
  files,
  patch,
  addFiles,
  setFiles,
}: {
  form: IntakeAnswers;
  files: IntakeFiles;
  patch: (next: Partial<IntakeAnswers>) => void;
  addFiles: (kind: "idFront" | "idBack" | "polstFront" | "polstBack" | "ahcd", files: File[]) => void;
  setFiles: Dispatch<SetStateAction<IntakeFiles>>;
}) {
  const docs = form.documents;
  const setDoc = (key: keyof typeof docs, value: Tri) => patch({ documents: { ...docs, [key]: value } });
  return (
    <Card title="Legal and advance care documents" hint="Just tell us which copies you have. No clinical details.">
      <DocRow label="Power of Attorney for Healthcare" value={docs.healthcarePoa} onChange={(value) => setDoc("healthcarePoa", value)} />
      <DocRow label="Financial Power of Attorney" value={docs.financialPoa} onChange={(value) => setDoc("financialPoa", value)} />
      <DocRow label="Advance Health Care Directive" value={docs.ahcd} onChange={(value) => setDoc("ahcd", value)} />
      <UploadButton label="Upload the directive" file={null} multiple onFiles={(picked) => addFiles("ahcd", picked)} />
      {files.ahcd.length ? (
        <div className="flex flex-wrap gap-2 text-xs text-muted">
          {files.ahcd.map((file, index) => (
            <span key={`${file.name}-${index}`} className="rounded-md bg-bg px-2 py-1">{file.name}</span>
          ))}
          <button type="button" className="underline" onClick={() => setFiles((current) => ({ ...current, ahcd: [] }))}>Remove</button>
        </div>
      ) : (
        <p className="text-xs text-muted">One PDF, or several scanned pages / camera photos.</p>
      )}
      <DocRow label="POLST" value={docs.polst} onChange={(value) => setDoc("polst", value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <UploadButton label="POLST, front" file={files.polstFront} onFiles={(picked) => addFiles("polstFront", picked)} />
        <UploadButton label="POLST, back" file={files.polstBack} onFiles={(picked) => addFiles("polstBack", picked)} />
      </div>
      <p className="text-xs text-muted">Front and back only. We do not ask POLST medical questions here.</p>
      <DocRow label="Conservatorship / guardianship papers, if applicable" value={docs.conservatorship} onChange={(value) => setDoc("conservatorship", value)} />
      <div className="grid gap-4 pt-2 sm:grid-cols-3">
        <Field label="Healthcare decision-maker">
          <Input value={form.decisionMaker.name} onChange={(event) => patch({ decisionMaker: { ...form.decisionMaker, name: event.target.value } })} />
        </Field>
        <Field label="Relationship">
          <Input value={form.decisionMaker.relationship} onChange={(event) => patch({ decisionMaker: { ...form.decisionMaker, relationship: event.target.value } })} />
        </Field>
        <Field label="Best phone">
          <Input value={form.decisionMaker.phone} onChange={(event) => patch({ decisionMaker: { ...form.decisionMaker, phone: event.target.value } })} />
        </Field>
      </div>
    </Card>
  );
}

function Daily({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  const setCare = (key: keyof IntakeAnswers["care"], value: CareLevel) => patch({ care: { ...form.care, [key]: value } });
  return (
    <>
      <p className="text-sm text-muted">Tell us what a typical day looks like. Clinical diets and medical instructions come from the LIC 602A.</p>
      <Card title="Mobility and transfers" hint="LIC 603A, LIC 625">
        <Field label="How does your loved one get around day to day?">
          <Choice
            options={[
              { id: "independent", label: "Walks independently" },
              { id: "cane", label: "Cane" },
              { id: "walker", label: "Walker" },
              { id: "wheelchair", label: "Wheelchair" },
              { id: "bed", label: "Mostly bed-bound" },
            ]}
            value={form.mobility}
            onChange={(value) => patch({ mobility: value as string[] })}
          />
        </Field>
        <Field label="Transfers, such as bed, chair, or shower">
          <Choice
            options={[
              { id: "independent", label: "Independent" },
              { id: "standby", label: "Standby / supervision" },
              { id: "one", label: "1-person assist" },
              { id: "two", label: "2-person assist" },
            ]}
            value={form.transfers}
            onChange={(value) => patch({ transfers: String(value) })}
          />
        </Field>
        <Field label="Any fall worries, balance notes, or the best way to help them move safely?">
          <Textarea value={form.fallNotes} onChange={(event) => patch({ fallNotes: event.target.value })} />
        </Field>
      </Card>
      <Card title="Personal care preferences">
        {(
          [
            ["bathing", "Bathing / showering"],
            ["dressing", "Dressing"],
            ["grooming", "Grooming (hair, teeth, shaving)"],
            ["toileting", "Toileting / incontinence"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <Choice options={CARE} value={form.care[key]} onChange={(value) => setCare(key, value as CareLevel)} />
          </Field>
        ))}
        <Field label="Helpful tips" hint="Morning or evening showers, caregiver preference, anything that makes care easier">
          <Textarea value={form.carePreferences} onChange={(event) => patch({ carePreferences: event.target.value })} />
        </Field>
      </Card>
      <Card title="Meals and food preferences" hint="Medical diets come from the doctor">
        <Field label="Mealtime support">
          <Choice
            options={[
              { id: "independent", label: "Feeds self independently" },
              { id: "setup", label: "Needs setup" },
              { id: "hands_on", label: "Needs hands-on help" },
            ]}
            value={form.mealSupport}
            onChange={(value) => patch({ mealSupport: value as string[] })}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Favorite foods and drinks">
            <Input value={form.favoriteFoods} onChange={(event) => patch({ favoriteFoods: event.target.value })} />
          </Field>
          <Field label="Foods they dislike">
            <Input value={form.dislikedFoods} onChange={(event) => patch({ dislikedFoods: event.target.value })} />
          </Field>
        </div>
        <Field label="Cultural or religious food preferences and favorite snacks">
          <Textarea value={form.culturalFoods} onChange={(event) => patch({ culturalFoods: event.target.value })} />
        </Field>
      </Card>
      <Card title="Sleep and daily rhythm">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Usual wake-up time">
            <Input value={form.wakeTime} onChange={(event) => patch({ wakeTime: event.target.value })} />
          </Field>
          <Field label="Usual bedtime">
            <Input value={form.bedTime} onChange={(event) => patch({ bedTime: event.target.value })} />
          </Field>
          <Field label="Daytime naps">
            <Choice
              options={[
                { id: "rarely", label: "Rarely" },
                { id: "sometimes", label: "Sometimes" },
                { id: "daily", label: "Daily" },
              ]}
              value={form.naps}
              onChange={(value) => patch({ naps: String(value) })}
            />
          </Field>
        </div>
        <Field label="Nighttime habits" hint="Gets up for the bathroom, prefers a nightlight, restless at night">
          <Textarea value={form.nightHabits} onChange={(event) => patch({ nightHabits: event.target.value })} />
        </Field>
      </Card>
      <Card title="Vision, hearing, speech, and helpful devices" hint="Also helps us prepare LIC 9158">
        <Choice
          options={[
            { id: "glasses", label: "Glasses / contacts" },
            { id: "hearing", label: "Hearing aids" },
            { id: "dentures", label: "Dentures" },
            { id: "speech", label: "Communication or speech support" },
          ]}
          value={form.devices}
          onChange={(value) => patch({ devices: value as string[] })}
        />
        <Field label="Any tips for communicating clearly?">
          <Textarea value={form.communicationTips} onChange={(event) => patch({ communicationTips: event.target.value })} />
        </Field>
        <Field label="Would a free specialized California telephone help? Amplified, captioned, or large-button.">
          <Choice
            options={[
              { id: "yes", label: "Yes" },
              { id: "no", label: "No" },
              { id: "unsure", label: "Not sure" },
            ]}
            value={form.specializedPhone}
            onChange={(value) => patch({ specializedPhone: value as IntakeAnswers["specializedPhone"] })}
          />
        </Field>
      </Card>
    </>
  );
}

function Joy({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  return (
    <Card title="Memory, personality, and what brings joy" hint="LIC 603A, LIC 625">
      <Field label="Everyday memory and orientation" hint="What do they remember easily? Any forgetfulness, confusion, wandering, or late-afternoon restlessness?">
        <Textarea value={form.memoryNotes} onChange={(event) => patch({ memoryNotes: event.target.value })} />
      </Field>
      <Field label="Personality, comfort, and triggers" hint="What helps them feel calm and respected? What tends to upset them? How should caregivers approach them?">
        <Textarea value={form.personalityNotes} onChange={(event) => patch({ personalityNotes: event.target.value })} />
      </Field>
      <Field label="Hobbies, interests, and daily joys" hint="TV, music, reading, crafts, faith, outdoors. Quiet time or social time?">
        <Textarea value={form.hobbies} onChange={(event) => patch({ hobbies: event.target.value })} />
      </Field>
      <Field label="Family visits and outings" hint="Who visits, typical days and times, favorite meals or outings.">
        <Textarea value={form.visits} onChange={(event) => patch({ visits: event.target.value })} />
      </Field>
    </Card>
  );
}

function Belongings({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  return (
    <Card title="Personal belongings and valuables" hint="LIC 621. We inventory each item with you on move-in day.">
      <Field label="Which items do you plan to bring?">
        <Choice
          options={[
            { id: "clothing", label: "Clothing and shoes" },
            { id: "furniture", label: "Furniture" },
            { id: "electronics", label: "TV / electronics / phone" },
            { id: "devices", label: "Glasses / hearing aids / dentures" },
            { id: "mobility", label: "Mobility equipment" },
            { id: "keepsakes", label: "Sentimental jewelry or keepsakes" },
          ]}
          value={form.belongings}
          onChange={(value) => patch({ belongings: value as string[] })}
        />
      </Field>
      <Field label="Notes on furniture or special items">
        <Textarea value={form.furnitureNotes} onChange={(event) => patch({ furnitureNotes: event.target.value })} />
      </Field>
      <Field label="Will valuables stay with family, or need locked storage?">
        <Choice
          options={[
            { id: "with_family", label: "Keeping valuables with family" },
            { id: "locked", label: "Bringing items for locked storage" },
          ]}
          value={form.valuables}
          onChange={(value) => patch({ valuables: value as IntakeAnswers["valuables"] })}
        />
      </Field>
    </Card>
  );
}

function Close({ form, patch }: { form: IntakeAnswers; patch: (next: Partial<IntakeAnswers>) => void }) {
  const c = form.completedBy;
  const set = (next: Partial<typeof c>) => patch({ completedBy: { ...c, ...next } });
  return (
    <>
      <Card title="Anything else you want us to know">
        <Field label="Special requests, traditions, cherished routines, or questions before move-in">
          <Textarea className="min-h-36" value={form.anythingElse} onChange={(event) => patch({ anythingElse: event.target.value })} />
        </Field>
      </Card>
      <Card title="Form completed by">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your full name">
            <Input value={c.name} onChange={(event) => set({ name: event.target.value })} />
          </Field>
          <Field label="Relationship to resident">
            <Input value={c.relationship} onChange={(event) => set({ relationship: event.target.value })} />
          </Field>
          <Field label="Date">
            <Input type="date" value={c.date} onChange={(event) => set({ date: event.target.value })} />
          </Field>
          <Field label="Best phone for follow-up">
            <Input value={c.phone} onChange={(event) => set({ phone: event.target.value })} />
          </Field>
          <Field label="Best email for follow-up">
            <Input type="email" value={c.email} onChange={(event) => set({ email: event.target.value })} />
          </Field>
        </div>
      </Card>
    </>
  );
}

function Review({ form, files }: { form: IntakeAnswers; files: IntakeFiles }) {
  const uploads = [
    files.idFront ? "ID card, front" : null,
    files.idBack ? "ID card, back" : null,
    files.ahcd.length ? `Advance directive (${files.ahcd.length} file${files.ahcd.length === 1 ? "" : "s"})` : null,
    files.polstFront ? "POLST, front" : null,
    files.polstBack ? "POLST, back" : null,
  ].filter(Boolean);
  return (
    <Card title="Ready to send">
      <p className="text-sm leading-relaxed">
        This sends {form.resident.legalName || "your loved one"}'s intake to Wholesome Haven. You can go back to change any answer.
      </p>
      <p className="flex items-start gap-2 text-sm text-muted">
        <Shield className="mt-0.5 size-4 shrink-0 text-primary" />
        Social Security, insurance, Medicare, the identification card, the advance directive, and the POLST stay in the private resident record. They are not posted publicly.
      </p>
      <p className="text-sm">
        <span className="font-medium">Documents attached: </span>
        {uploads.length ? uploads.join(", ") : "None yet. You can still send the form and bring copies later."}
      </p>
    </Card>
  );
}
