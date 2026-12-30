import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { sendStaffMailSafe } from "@/lib/mail.server";
import { SITE } from "@/lib/site";
import {
  emptyIntake,
  residentFolderName,
  summarizeIntake,
  type IntakeAnswers,
  type IntakeFiles,
  type UploadPayload,
} from "@/lib/intake-model";
import { buildIntakePdf } from "@/lib/intake-pdf";
import {
  driveAccessToken,
  findOrCreateResidentFolder,
  intakeDriveConnected,
  intakeDriveConfigured,
  uploadDriveFile,
} from "@/lib/intake-drive.server";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

function keyMaterial(): Buffer | null {
  const secret = process.env.BETTER_AUTH_SECRET?.trim() || process.env.INTAKE_SECRET?.trim();
  if (secret) return createHash("sha256").update(`wh-intake:${secret}`).digest();
  if (process.env.DATABASE_URL?.trim() || process.env.RAILWAY_ENVIRONMENT) return null;
  return createHash("sha256").update("wh-intake-preview-only").digest();
}

function encryptSecret(plain: string): string | null {
  const key = keyMaterial();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function decryptSecret(stored: string | null): string | null {
  if (!stored) return null;
  const key = keyMaterial();
  if (!key) return null;
  const [ivText, tagText, dataText] = stored.split(".");
  if (!ivText || !tagText || !dataText) return null;
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]).toString("utf8");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(source: Record<string, unknown>, key: string, max = 2000): string {
  const value = source[key];
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function oneOf<T extends string>(source: Record<string, unknown>, key: string, allowed: readonly T[]): T | "" {
  const value = source[key];
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : "";
}

function many(source: Record<string, unknown>, key: string, allowed: readonly string[]): string[] {
  const value = source[key];
  if (!Array.isArray(value)) return [];
  const picked = value.filter((item): item is string => typeof item === "string" && allowed.includes(item));
  return [...new Set(picked)];
}

function person(raw: unknown) {
  const source = asRecord(raw);
  return {
    name: text(source, "name", 160),
    relationship: text(source, "relationship", 120),
    phone: text(source, "phone", 40),
    address: text(source, "address", 300),
    email: text(source, "email", 160),
  };
}

function office(raw: unknown) {
  const source = asRecord(raw);
  return {
    name: text(source, "name", 160),
    detail: text(source, "detail", 240),
    phone: text(source, "phone", 40),
  };
}

function cleanAnswers(raw: unknown): IntakeAnswers {
  const source = asRecord(raw);
  const base = emptyIntake();
  const resident = asRecord(source.resident);
  const responsible = asRecord(source.responsible);
  const documents = asRecord(source.documents);
  const care = asRecord(source.care);
  const completed = asRecord(source.completedBy);
  const decision = asRecord(source.decisionMaker);
  const relatives = Array.isArray(source.relatives) ? source.relatives.slice(0, 6).map(person) : base.relatives;
  const ssnDigits = text(resident, "ssn", 20).replace(/\D/g, "").slice(0, 9);
  const prefer = resident.ssnPreferInPerson === true;
  return {
    ...base,
    resident: {
      legalName: text(resident, "legalName", 160),
      preferredName: text(resident, "preferredName", 80),
      dob: text(resident, "dob", 20),
      gender: text(resident, "gender", 40),
      moveInDate: text(resident, "moveInDate", 20),
      maritalStatus: oneOf(resident, "maritalStatus", ["married", "widowed", "divorced", "single", "other"] as const),
      maritalOther: text(resident, "maritalOther", 80),
      address: text(resident, "address", 300),
      languages: text(resident, "languages", 160),
      faith: text(resident, "faith", 160),
      clergy: text(resident, "clergy", 160),
      ssn: prefer ? "" : ssnDigits,
      ssnPreferInPerson: prefer,
      hasIdCard: oneOf(resident, "hasIdCard", ["yes", "no", "unsure"] as const),
    },
    responsible: {
      name: text(responsible, "name", 160),
      relationship: text(responsible, "relationship", 120),
      address: text(responsible, "address", 300),
      cell: text(responsible, "cell", 40),
      otherPhone: text(responsible, "otherPhone", 40),
      email: text(responsible, "email", 160),
    },
    emergency1: person(source.emergency1),
    emergency2: person(source.emergency2),
    relatives: relatives.length ? relatives : base.relatives,
    medicalRelease: oneOf(source, "medicalRelease", ["same", "specific"] as const),
    medicalReleaseNames: text(source, "medicalReleaseNames", 500),
    absence1: { name: text(asRecord(source.absence1), "name", 160), phone: text(asRecord(source.absence1), "phone", 40) },
    absence2: { name: text(asRecord(source.absence2), "name", 160), phone: text(asRecord(source.absence2), "phone", 40) },
    physician: office(source.physician),
    dentist: office(source.dentist),
    hospital: text(source, "hospital", 160),
    pharmacy: office(source.pharmacy),
    hospice: office(source.hospice),
    coverage: many(source, "coverage", ["medicare", "medi_cal", "private", "ltc", "private_pay"]),
    insuranceCompany: text(source, "insuranceCompany", 160),
    insuranceNumber: text(source, "insuranceNumber", 60),
    medicareNumber: text(source, "medicareNumber", 60),
    billingEmail: text(source, "billingEmail", 160),
    paymentMethod: oneOf(source, "paymentMethod", ["check", "ach", "autopay", "other"] as const),
    paymentOther: text(source, "paymentOther", 80),
    mortuaryName: text(source, "mortuaryName", 160),
    mortuaryPhone: text(source, "mortuaryPhone", 40),
    mortuaryNone: source.mortuaryNone === true,
    documents: {
      healthcarePoa: oneOf(documents, "healthcarePoa", ["yes", "in_progress", "no"] as const),
      financialPoa: oneOf(documents, "financialPoa", ["yes", "in_progress", "no"] as const),
      ahcd: oneOf(documents, "ahcd", ["yes", "in_progress", "no"] as const),
      polst: oneOf(documents, "polst", ["yes", "in_progress", "no"] as const),
      conservatorship: oneOf(documents, "conservatorship", ["yes", "in_progress", "no"] as const),
    },
    decisionMaker: {
      name: text(decision, "name", 160),
      relationship: text(decision, "relationship", 120),
      phone: text(decision, "phone", 40),
    },
    mobility: many(source, "mobility", ["independent", "cane", "walker", "wheelchair", "bed"]),
    transfers: oneOf(source, "transfers", ["independent", "standby", "one", "two"] as const),
    fallNotes: text(source, "fallNotes", 2000),
    care: {
      bathing: oneOf(care, "bathing", ["independent", "reminders", "hands_on"] as const),
      dressing: oneOf(care, "dressing", ["independent", "reminders", "hands_on"] as const),
      grooming: oneOf(care, "grooming", ["independent", "reminders", "hands_on"] as const),
      toileting: oneOf(care, "toileting", ["independent", "reminders", "hands_on"] as const),
    },
    carePreferences: text(source, "carePreferences", 2000),
    mealSupport: many(source, "mealSupport", ["independent", "setup", "hands_on"]),
    favoriteFoods: text(source, "favoriteFoods", 500),
    dislikedFoods: text(source, "dislikedFoods", 500),
    culturalFoods: text(source, "culturalFoods", 500),
    wakeTime: text(source, "wakeTime", 40),
    bedTime: text(source, "bedTime", 40),
    naps: oneOf(source, "naps", ["rarely", "sometimes", "daily"] as const),
    nightHabits: text(source, "nightHabits", 1000),
    devices: many(source, "devices", ["glasses", "hearing", "dentures", "speech"]),
    communicationTips: text(source, "communicationTips", 1000),
    specializedPhone: oneOf(source, "specializedPhone", ["yes", "no", "unsure"] as const),
    memoryNotes: text(source, "memoryNotes", 2000),
    personalityNotes: text(source, "personalityNotes", 2000),
    hobbies: text(source, "hobbies", 2000),
    visits: text(source, "visits", 2000),
    belongings: many(source, "belongings", ["clothing", "furniture", "electronics", "devices", "mobility", "keepsakes"]),
    furnitureNotes: text(source, "furnitureNotes", 1000),
    valuables: oneOf(source, "valuables", ["with_family", "locked"] as const),
    anythingElse: text(source, "anythingElse", 4000),
    completedBy: {
      name: text(completed, "name", 160),
      relationship: text(completed, "relationship", 120),
      date: text(completed, "date", 20),
      phone: text(completed, "phone", 40),
      email: text(completed, "email", 160),
    },
  };
}

function cleanUpload(raw: unknown): UploadPayload | null {
  const source = asRecord(raw);
  const mime = text(source, "mime", 80);
  const name = text(source, "name", 160).replace(/[\\/]/g, " ") || "upload";
  let base64 = typeof source.base64 === "string" ? source.base64 : "";
  const comma = base64.indexOf(",");
  if (base64.startsWith("data:") && comma > 0) base64 = base64.slice(comma + 1);
  base64 = base64.replace(/\s/g, "");
  if (!ALLOWED_MIME.has(mime) || base64.length < 32 || base64.length > 8_000_000) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(base64)) return null;
  return { name, mime, base64 };
}

function cleanFiles(raw: unknown): IntakeFiles {
  const source = asRecord(raw);
  const ahcd = Array.isArray(source.ahcd) ? source.ahcd.slice(0, 8).map(cleanUpload).filter((file): file is UploadPayload => Boolean(file)) : [];
  return {
    idFront: cleanUpload(source.idFront),
    idBack: cleanUpload(source.idBack),
    ahcd,
    polstFront: cleanUpload(source.polstFront),
    polstBack: cleanUpload(source.polstBack),
    residentPhoto: cleanUpload(source.residentPhoto),
  };
}

async function assertIntakeAdmin() {
  const { requireUserId } = await import("@/lib/auth/verify.server");
  const userId = await requireUserId();
  const sql = await getSql();
  const rows = await sql<{ email: string | null }>`select email from "user" where id = ${userId} limit 1`;
  const email = (rows[0]?.email ?? "").trim().toLowerCase();
  const preview = !process.env.DATABASE_URL?.trim();
  const allowed =
    email === SITE.adminEmail.toLowerCase() ||
    email.endsWith("@wholesomehavensd.com") ||
    preview;
  if (!allowed) {
    const error = new Error("Forbidden");
    (error as Error & { status: number }).status = 403;
    throw error;
  }
  return { email, userId };
}

function extensionFor(file: UploadPayload): string {
  if (file.mime === "application/pdf") return "pdf";
  if (file.mime === "image/png") return "png";
  if (file.mime === "image/webp") return "webp";
  return "jpg";
}

function safeFilePart(value: string): string {
  return value.replace(/[^\w .'-]+/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Resident";
}

type StoredFile = {
  kind: string;
  file_name: string;
  mime_type: string;
  content_base64: string;
};

async function fileSubmissionToDrive(id: number): Promise<{ folderUrl: string | null; status: string; error: string | null }> {
  const sql = await getSql();
  const connected = await intakeDriveConnected();
  if (!intakeDriveConfigured() || !connected) {
    const error = intakeDriveConfigured()
      ? "Google Drive is not connected yet. Gabriel needs to connect admin@wholesomehavensd.com once from the intake review page."
      : "Google Drive credentials are not configured on this server yet.";
    await sql`update intake_submissions set drive_status = 'needs_connect', drive_error = ${error} where id = ${id}`;
    return { folderUrl: null, status: "needs_connect", error };
  }
  try {
    const rows = await sql<{
      payload: string;
      ssn_ciphertext: string | null;
      created_at: string;
      resident_name: string;
    }>`select payload, ssn_ciphertext, created_at, resident_name from intake_submissions where id = ${id} limit 1`;
    const row = rows[0];
    if (!row) throw new Error("Intake not found.");
    const form = cleanAnswers(JSON.parse(row.payload));
    const ssn = decryptSecret(row.ssn_ciphertext);
    const files = await sql<StoredFile>`
      select kind, file_name, mime_type, content_base64 from intake_files where submission_id = ${id} order by id
    `;
    const token = await driveAccessToken();
    const folder = await findOrCreateResidentFolder(token, residentFolderName(form) || row.resident_name);
    const submittedAt = new Date(row.created_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
    const pdf = await buildIntakePdf(form, ssn, submittedAt);
    const stamp = submittedAt.replace(/[^\dA-Za-z]+/g, "-").replace(/^-|-$/g, "");
    const resident = safeFilePart(residentFolderName(form) || row.resident_name);
    await uploadDriveFile(token, folder.id, `Family Intake - ${resident} - ${stamp}.pdf`, "application/pdf", Buffer.from(pdf));
    let ahcdIndex = 0;
    for (const file of files) {
      const ext = extensionFor({ name: file.file_name, mime: file.mime_type, base64: file.content_base64 });
      let label = file.file_name;
      if (file.kind === "id_front") label = `Identification Card - Front.${ext}`;
      else if (file.kind === "id_back") label = `Identification Card - Back.${ext}`;
      else if (file.kind === "polst_front") label = `POLST - Front.${ext}`;
      else if (file.kind === "polst_back") label = `POLST - Back.${ext}`;
      else if (file.kind === "ahcd") {
        ahcdIndex += 1;
        label = `Advance Health Care Directive ${ahcdIndex}.${ext}`;
      } else if (file.kind === "resident_photo") label = `Photo of Resident.${ext}`;
      await uploadDriveFile(token, folder.id, label, file.mime_type, Buffer.from(file.content_base64, "base64"));
    }
    const folderUrl = folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`;
    await sql`
      update intake_submissions
      set drive_folder_url = ${folderUrl}, drive_status = 'filed', drive_error = null
      where id = ${id}
    `;
    return { folderUrl, status: "filed", error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not file this intake to Google Drive.";
    await sql`update intake_submissions set drive_status = 'error', drive_error = ${message.slice(0, 500)} where id = ${id}`;
    return { folderUrl: null, status: "error", error: message };
  }
}

const uploadSchema = z.object({
  name: z.string(),
  mime: z.string(),
  base64: z.string(),
}).nullable();

export const submitIntake = createServerFn({ method: "POST" })
  .validator(
    z.object({
      answers: z.unknown(),
      files: z.object({
        idFront: uploadSchema,
        idBack: uploadSchema,
        ahcd: z.array(z.object({ name: z.string(), mime: z.string(), base64: z.string() })).max(8),
        polstFront: uploadSchema,
        polstBack: uploadSchema,
        residentPhoto: uploadSchema.optional(),
      }),
      companyWebsite: z.string().max(200).optional(),
    }),
  )
  .handler(async ({ data }) => {
    if (data.companyWebsite?.trim()) return { ok: true as const, id: 0 };
    const answers = cleanAnswers(data.answers);
    const files = cleanFiles(data.files);
    if (!answers.resident.legalName) {
      return { ok: false as const, error: "Please add your loved one's full legal name." };
    }
    if (!answers.completedBy.name || (!answers.completedBy.phone && !answers.completedBy.email)) {
      return { ok: false as const, error: "Please add your name and a phone number or email so we can follow up." };
    }
    if (answers.resident.ssn && answers.resident.ssn.length !== 9) {
      return { ok: false as const, error: "The Social Security number should be 9 digits, or leave it blank." };
    }
    let ssnCipher: string | null = null;
    if (answers.resident.ssn) {
      ssnCipher = encryptSecret(answers.resident.ssn);
      if (!ssnCipher) {
        return {
          ok: false as const,
          error: "We couldn't safely store the Social Security number. Leave it blank, choose “Prefer to share in person,” and submit again.",
        };
      }
    }
    const stored: IntakeAnswers = {
      ...answers,
      resident: { ...answers.resident, ssn: "" },
    };
    const sql = await getSql();
    const inserted = await sql<{ id: number }>`
      insert into intake_submissions (
        resident_name, preferred_name, contact_name, contact_phone, payload, ssn_ciphertext, drive_status
      ) values (
        ${stored.resident.legalName},
        ${stored.resident.preferredName || null},
        ${stored.completedBy.name},
        ${stored.completedBy.phone || stored.responsible.cell || null},
        ${JSON.stringify(stored)},
        ${ssnCipher},
        'pending'
      )
      returning id
    `;
    const id = inserted[0]?.id;
    if (!id) return { ok: false as const, error: "We couldn't save the form. Please try again." };
    const rows: { kind: string; file: UploadPayload }[] = [];
    if (files.idFront) rows.push({ kind: "id_front", file: files.idFront });
    if (files.idBack) rows.push({ kind: "id_back", file: files.idBack });
    if (files.polstFront) rows.push({ kind: "polst_front", file: files.polstFront });
    if (files.polstBack) rows.push({ kind: "polst_back", file: files.polstBack });
    if (files.residentPhoto) rows.push({ kind: "resident_photo", file: files.residentPhoto });
    for (const file of files.ahcd) rows.push({ kind: "ahcd", file });
    try {
      for (const row of rows) {
        const bytes = Buffer.from(row.file.base64, "base64").byteLength;
        await sql`
          insert into intake_files (submission_id, kind, file_name, mime_type, byte_size, content_base64)
          values (${id}, ${row.kind}, ${row.file.name}, ${row.file.mime}, ${bytes}, ${row.file.base64})
        `;
      }
    } catch {
      await sql`delete from intake_submissions where id = ${id}`;
      return { ok: false as const, error: "We couldn't save an uploaded document. Please try smaller photos or a PDF." };
    }
    const drive = await fileSubmissionToDrive(id);
    const reviewUrl = `${SITE.tourAppUrl}/welcome/admin`;
    void sendStaffMailSafe({
      to: SITE.email,
      subject: `Family intake received: ${stored.resident.legalName}`,
      text: `${stored.completedBy.name} submitted a family intake for ${stored.resident.legalName}. Review it at ${reviewUrl}. Uploaded documents are not included in this email.`,
      html: `<p>${stored.completedBy.name} submitted a family intake for <strong>${stored.resident.legalName}</strong>.</p><p><a href="${reviewUrl}">Open the intake review</a></p><p>Uploaded documents stay in the private record and are not attached to this email.</p>`,
    });
    return {
      ok: true as const,
      id,
      residentName: stored.resident.preferredName || stored.resident.legalName,
      driveStatus: drive.status,
    };
  });

export const getIntakeDriveStatus = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => {
    await assertIntakeAdmin();
    return {
      configured: intakeDriveConfigured(),
      connected: await intakeDriveConnected(),
    };
  });

export const listIntakes = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => {
    await assertIntakeAdmin();
    const sql = await getSql();
    return sql<{
      id: number;
      resident_name: string;
      preferred_name: string | null;
      contact_name: string | null;
      contact_phone: string | null;
      drive_status: string;
      drive_folder_url: string | null;
      created_at: string;
    }>`
      select id, resident_name, preferred_name, contact_name, contact_phone, drive_status, drive_folder_url, created_at
      from intake_submissions
      order by created_at desc
      limit 200
    `;
  });

export const getIntake = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data }) => {
    await assertIntakeAdmin();
    const sql = await getSql();
    const rows = await sql<{
      id: number;
      payload: string;
      ssn_ciphertext: string | null;
      drive_status: string;
      drive_error: string | null;
      drive_folder_url: string | null;
      created_at: string;
      resident_name: string;
    }>`
      select id, payload, ssn_ciphertext, drive_status, drive_error, drive_folder_url, created_at, resident_name
      from intake_submissions where id = ${data.id} limit 1
    `;
    const row = rows[0];
    if (!row) return null;
    const form = cleanAnswers(JSON.parse(row.payload));
    const files = await sql<{ id: number; kind: string; file_name: string; mime_type: string; byte_size: number }>`
      select id, kind, file_name, mime_type, byte_size from intake_files where submission_id = ${data.id} order by id
    `;
    return {
      id: row.id,
      createdAt: String(row.created_at),
      residentName: row.resident_name,
      driveStatus: row.drive_status,
      driveError: row.drive_error,
      driveFolderUrl: row.drive_folder_url,
      sections: summarizeIntake(form, decryptSecret(row.ssn_ciphertext)),
      files,
    };
  });

export const getIntakeFile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data }) => {
    await assertIntakeAdmin();
    const sql = await getSql();
    const rows = await sql<{ file_name: string; mime_type: string; content_base64: string }>`
      select file_name, mime_type, content_base64 from intake_files where id = ${data.id} limit 1
    `;
    const file = rows[0];
    if (!file) return null;
    return { name: file.file_name, mime: file.mime_type, base64: file.content_base64 };
  });

export const retryIntakeDrive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ id: z.number().int().positive() }))
  .handler(async ({ data }) => {
    await assertIntakeAdmin();
    return fileSubmissionToDrive(data.id);
  });
