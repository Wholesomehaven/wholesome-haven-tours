import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { summarizeIntake, type IntakeAnswers } from "./intake-model";

function ascii(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\u0020-\u007E\n]/g, "");
}

export async function buildIntakePdf(form: IntakeAnswers, ssn: string | null, submittedAt: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.17, 0.16, 0.12);
  const sage = rgb(0.35, 0.45, 0.27);
  const muted = rgb(0.42, 0.4, 0.35);
  const sections = summarizeIntake(form, ssn);

  let page = pdf.addPage([612, 792]);
  let y = 748;
  const left = 54;
  const width = 504;

  const newPage = () => {
    page = pdf.addPage([612, 792]);
    y = 748;
  };

  const ensure = (needed: number) => {
    if (y - needed < 54) newPage();
  };

  const wrap = (text: string, size: number, useBold = false) => {
    const face = useBold ? bold : font;
    const words = ascii(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (face.widthOfTextAtSize(next, size) > width && current) {
        lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  };

  const drawLines = (lines: string[], size: number, color: ReturnType<typeof rgb>, useBold = false, gap = 3) => {
    const face = useBold ? bold : font;
    for (const line of lines) {
      ensure(size + gap);
      page.drawText(line, { x: left, y: y - size, size, font: face, color });
      y -= size + gap;
    }
  };

  drawLines(["Wholesome Haven Senior Living"], 11, sage, true);
  drawLines(["Family Intake Questionnaire"], 18, ink, true, 4);
  drawLines([`Submitted ${ascii(submittedAt)}  ·  10034 View Crest Court, Spring Valley, CA 91977`], 9, muted, false, 8);
  drawLines(
    ["This summary is for admission preparation. Medical diagnoses, medications, and clinical orders come from the physician's LIC 602A."],
    9,
    muted,
    false,
    14,
  );

  for (const section of sections) {
    ensure(36);
    drawLines([section.title], 13, sage, true, 3);
    if (section.note) drawLines([section.note], 8, muted, false, 8);
    for (const row of section.rows) {
      const valueLines = ascii(row.value).split("\n").flatMap((part) => wrap(part || "Not answered", 10));
      ensure(22 + valueLines.length * 13);
      drawLines([row.label], 8, muted, true, 2);
      drawLines(valueLines, 10, ink, false, 8);
    }
    y -= 6;
  }

  drawLines(
    ["Wholesome Haven Senior Living  ·  admin@wholesomehavensd.com  ·  (818) 749-6701  ·  License #374605049"],
    8,
    muted,
  );

  return pdf.save();
}
