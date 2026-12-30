export type Tri = "" | "yes" | "in_progress" | "no";
export type CareLevel = "" | "independent" | "reminders" | "hands_on";

export type IntakeAnswers = {
  resident: {
    legalName: string;
    preferredName: string;
    dob: string;
    gender: string;
    moveInDate: string;
    maritalStatus: string;
    maritalOther: string;
    address: string;
    languages: string;
    faith: string;
    clergy: string;
    ssn: string;
    ssnPreferInPerson: boolean;
    hasIdCard: "" | "yes" | "no" | "unsure";
  };
  responsible: {
    name: string;
    relationship: string;
    address: string;
    cell: string;
    otherPhone: string;
    email: string;
  };
  emergency1: Person;
  emergency2: Person;
  relatives: Person[];
  medicalRelease: "" | "same" | "specific";
  medicalReleaseNames: string;
  absence1: { name: string; phone: string };
  absence2: { name: string; phone: string };
  physician: Office;
  dentist: Office;
  hospital: string;
  pharmacy: Office;
  hospice: Office;
  coverage: string[];
  insuranceCompany: string;
  insuranceNumber: string;
  medicareNumber: string;
  billingEmail: string;
  paymentMethod: string;
  paymentOther: string;
  mortuaryName: string;
  mortuaryPhone: string;
  mortuaryNone: boolean;
  documents: {
    healthcarePoa: Tri;
    financialPoa: Tri;
    ahcd: Tri;
    polst: Tri;
    conservatorship: Tri;
  };
  decisionMaker: { name: string; relationship: string; phone: string };
  mobility: string[];
  transfers: string;
  fallNotes: string;
  care: {
    bathing: CareLevel;
    dressing: CareLevel;
    grooming: CareLevel;
    toileting: CareLevel;
  };
  carePreferences: string;
  mealSupport: string[];
  favoriteFoods: string;
  dislikedFoods: string;
  culturalFoods: string;
  wakeTime: string;
  bedTime: string;
  naps: string;
  nightHabits: string;
  devices: string[];
  communicationTips: string;
  specializedPhone: "" | "yes" | "no" | "unsure";
  memoryNotes: string;
  personalityNotes: string;
  hobbies: string;
  visits: string;
  belongings: string[];
  furnitureNotes: string;
  valuables: "" | "with_family" | "locked";
  anythingElse: string;
  completedBy: {
    name: string;
    relationship: string;
    date: string;
    phone: string;
    email: string;
  };
};

export type Person = {
  name: string;
  relationship: string;
  phone: string;
  address: string;
  email: string;
};

export type Office = { name: string; detail: string; phone: string };

export type UploadPayload = { name: string; mime: string; base64: string };

export type IntakeFiles = {
  idFront: UploadPayload | null;
  idBack: UploadPayload | null;
  ahcd: UploadPayload[];
  polstFront: UploadPayload | null;
  polstBack: UploadPayload | null;
  residentPhoto: UploadPayload | null;
};

const person = (): Person => ({
  name: "",
  relationship: "",
  phone: "",
  address: "",
  email: "",
});

const office = (): Office => ({ name: "", detail: "", phone: "" });

export function emptyIntake(): IntakeAnswers {
  return {
    resident: {
      legalName: "",
      preferredName: "",
      dob: "",
      gender: "",
      moveInDate: "",
      maritalStatus: "",
      maritalOther: "",
      address: "",
      languages: "",
      faith: "",
      clergy: "",
      ssn: "",
      ssnPreferInPerson: false,
      hasIdCard: "",
    },
    responsible: {
      name: "",
      relationship: "",
      address: "",
      cell: "",
      otherPhone: "",
      email: "",
    },
    emergency1: person(),
    emergency2: person(),
    relatives: [person(), person()],
    medicalRelease: "",
    medicalReleaseNames: "",
    absence1: { name: "", phone: "" },
    absence2: { name: "", phone: "" },
    physician: office(),
    dentist: office(),
    hospital: "",
    pharmacy: office(),
    hospice: office(),
    coverage: [],
    insuranceCompany: "",
    insuranceNumber: "",
    medicareNumber: "",
    billingEmail: "",
    paymentMethod: "",
    paymentOther: "",
    mortuaryName: "",
    mortuaryPhone: "",
    mortuaryNone: false,
    documents: {
      healthcarePoa: "",
      financialPoa: "",
      ahcd: "",
      polst: "",
      conservatorship: "",
    },
    decisionMaker: { name: "", relationship: "", phone: "" },
    mobility: [],
    transfers: "",
    fallNotes: "",
    care: { bathing: "", dressing: "", grooming: "", toileting: "" },
    carePreferences: "",
    mealSupport: [],
    favoriteFoods: "",
    dislikedFoods: "",
    culturalFoods: "",
    wakeTime: "",
    bedTime: "",
    naps: "",
    nightHabits: "",
    devices: [],
    communicationTips: "",
    specializedPhone: "",
    memoryNotes: "",
    personalityNotes: "",
    hobbies: "",
    visits: "",
    belongings: [],
    furnitureNotes: "",
    valuables: "",
    anythingElse: "",
    completedBy: { name: "", relationship: "", date: "", phone: "", email: "" },
  };
}

export function emptyFiles(): IntakeFiles {
  return { idFront: null, idBack: null, ahcd: [], polstFront: null, polstBack: null, residentPhoto: null };
}

const COVERAGE: Record<string, string> = {
  medicare: "Medicare",
  medi_cal: "Medi-Cal",
  private: "Private / Supplemental",
  ltc: "Long-term care insurance",
  private_pay: "Private pay only",
};

const PAYMENT: Record<string, string> = {
  check: "Check",
  ach: "ACH / bank transfer",
  autopay: "Auto-pay",
  other: "Other",
};

const MOBILITY: Record<string, string> = {
  independent: "Walks independently",
  cane: "Cane",
  walker: "Walker",
  wheelchair: "Wheelchair",
  bed: "Mostly bed-bound",
};

const TRANSFER: Record<string, string> = {
  independent: "Independent",
  standby: "Standby / supervision",
  one: "1-person assist",
  two: "2-person assist",
};

const CARE: Record<string, string> = {
  independent: "Independent",
  reminders: "Reminders",
  hands_on: "Hands-on help",
};

const MEALS: Record<string, string> = {
  independent: "Feeds self independently",
  setup: "Needs setup (cutting food, opening items)",
  hands_on: "Needs hands-on help",
};

const DEVICES: Record<string, string> = {
  glasses: "Glasses / contacts",
  hearing: "Hearing aids",
  dentures: "Dentures",
  speech: "Communication or speech support",
};

const BELONGINGS: Record<string, string> = {
  clothing: "Clothing and shoes",
  furniture: "Furniture",
  electronics: "TV / electronics / phone",
  devices: "Glasses / hearing aids / dentures",
  mobility: "Mobility equipment",
  keepsakes: "Sentimental jewelry or keepsakes",
};

const TRI: Record<string, string> = {
  yes: "Yes, will provide a copy",
  in_progress: "In progress",
  no: "No",
};

const YESNO: Record<string, string> = {
  yes: "Yes",
  no: "No",
  unsure: "Not sure",
  same: "Same as the responsible party and emergency contacts",
  specific: "Only the people listed",
  with_family: "Keeping valuables with family",
  locked: "Bringing items for locked storage",
};

function labelMap(map: Record<string, string>, ids: string[]): string {
  return ids.map((id) => map[id] || id).filter(Boolean).join(", ");
}

function show(value: string | boolean | null | undefined): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = (value ?? "").toString().trim();
  return text || "Not answered";
}

function tri(value: Tri): string {
  return value ? TRI[value] || value : "Not answered";
}

export type SummarySection = { title: string; note?: string; rows: { label: string; value: string }[] };

export function summarizeIntake(form: IntakeAnswers, ssn?: string | null): SummarySection[] {
  const r = form.resident;
  const marital =
    r.maritalStatus === "other"
      ? `Other: ${r.maritalOther || "Not answered"}`
      : r.maritalStatus
        ? r.maritalStatus[0]?.toUpperCase() + r.maritalStatus.slice(1)
        : "Not answered";
  return [
    {
      title: "About your loved one",
      note: "For LIC 601 and LIC 604A. Clinical diagnoses stay on the physician's LIC 602A.",
      rows: [
        { label: "Full legal name", value: show(r.legalName) },
        { label: "Preferred name", value: show(r.preferredName) },
        { label: "Date of birth", value: show(r.dob) },
        { label: "Gender", value: show(r.gender) },
        { label: "Target move-in date", value: show(r.moveInDate) },
        { label: "Marital status", value: marital },
        { label: "Current / previous home address", value: show(r.address) },
        { label: "Primary language(s)", value: show(r.languages) },
        { label: "Religion / faith / spiritual practices", value: show(r.faith) },
        { label: "Church or clergy", value: show(r.clergy) },
        {
          label: "Social Security number (optional)",
          value: r.ssnPreferInPerson
            ? "Prefers to share in person"
            : ssn
              ? ssn
              : "Not provided",
        },
        {
          label: "Identification card",
          value: r.hasIdCard ? YESNO[r.hasIdCard] || r.hasIdCard : "Not answered",
        },
      ],
    },
    {
      title: "Family, responsible party, and emergency contacts",
      note: "For LIC 601, 604A, 605A, 627C, and the absentee plan.",
      rows: [
        { label: "Responsible party", value: show(form.responsible.name) },
        { label: "Relationship", value: show(form.responsible.relationship) },
        { label: "Mailing address", value: show(form.responsible.address) },
        { label: "Cell phone", value: show(form.responsible.cell) },
        { label: "Home / work phone", value: show(form.responsible.otherPhone) },
        { label: "Email", value: show(form.responsible.email) },
        { label: "Emergency contact 1", value: personLine(form.emergency1) },
        { label: "Emergency contact 2", value: personLine(form.emergency2) },
        {
          label: "Other relatives or friends",
          value:
            form.relatives
              .map(personLine)
              .filter((line) => line !== "Not answered")
              .join("\n") || "Not answered",
        },
        {
          label: "Who may receive medical updates",
          value: form.medicalRelease
            ? `${YESNO[form.medicalRelease] || form.medicalRelease}${form.medicalRelease === "specific" && form.medicalReleaseNames ? `: ${form.medicalReleaseNames}` : ""}`
            : "Not answered",
        },
        { label: "Unexpected absence, first call", value: pair(form.absence1.name, form.absence1.phone) },
        { label: "Unexpected absence, second call", value: pair(form.absence2.name, form.absence2.phone) },
      ],
    },
    {
      title: "Doctors, pharmacy, hospital, and practical contacts",
      note: "For LIC 601 and LIC 627C. Medical orders come from the LIC 602A.",
      rows: [
        { label: "Primary care physician", value: officeLine(form.physician) },
        { label: "Dentist", value: officeLine(form.dentist) },
        { label: "Preferred hospital", value: show(form.hospital) },
        { label: "Preferred pharmacy", value: officeLine(form.pharmacy) },
        { label: "Hospice or home health", value: officeLine(form.hospice) },
        { label: "Coverage", value: form.coverage.length ? labelMap(COVERAGE, form.coverage) : "Not answered" },
        { label: "Insurance company", value: show(form.insuranceCompany) },
        { label: "Insurance number", value: show(form.insuranceNumber) },
        { label: "Medicare number", value: show(form.medicareNumber) },
        { label: "Billing email", value: show(form.billingEmail) },
        {
          label: "Preferred payment method",
          value: form.paymentMethod
            ? `${PAYMENT[form.paymentMethod] || form.paymentMethod}${form.paymentMethod === "other" && form.paymentOther ? `: ${form.paymentOther}` : ""}`
            : "Not answered",
        },
        {
          label: "Mortuary / funeral preference",
          value: form.mortuaryNone
            ? "No preference at this time"
            : pair(form.mortuaryName, form.mortuaryPhone),
        },
      ],
    },
    {
      title: "Legal and advance care documents",
      note: "Copy checklist only. No clinical POLST or directive questions.",
      rows: [
        { label: "Power of Attorney for Healthcare", value: tri(form.documents.healthcarePoa) },
        { label: "Financial Power of Attorney", value: tri(form.documents.financialPoa) },
        { label: "Advance Health Care Directive", value: tri(form.documents.ahcd) },
        { label: "POLST", value: tri(form.documents.polst) },
        { label: "Conservatorship / guardianship papers", value: tri(form.documents.conservatorship) },
        { label: "Healthcare decision-maker", value: personLine(form.decisionMaker) },
      ],
    },
    {
      title: "Everyday care and daily routines",
      note: "For LIC 603A, LIC 625, and LIC 9158.",
      rows: [
        { label: "Mobility", value: form.mobility.length ? labelMap(MOBILITY, form.mobility) : "Not answered" },
        { label: "Transfers", value: form.transfers ? TRANSFER[form.transfers] || form.transfers : "Not answered" },
        { label: "Falls, balance, and how to help them move", value: show(form.fallNotes) },
        { label: "Bathing / showering", value: care(form.care.bathing) },
        { label: "Dressing", value: care(form.care.dressing) },
        { label: "Grooming", value: care(form.care.grooming) },
        { label: "Toileting / incontinence", value: care(form.care.toileting) },
        { label: "Personal care preferences", value: show(form.carePreferences) },
        { label: "Mealtime support", value: form.mealSupport.length ? labelMap(MEALS, form.mealSupport) : "Not answered" },
        { label: "Favorite foods and drinks", value: show(form.favoriteFoods) },
        { label: "Foods they dislike", value: show(form.dislikedFoods) },
        { label: "Cultural or religious food preferences and snacks", value: show(form.culturalFoods) },
        { label: "Usual wake-up time", value: show(form.wakeTime) },
        { label: "Usual bedtime", value: show(form.bedTime) },
        { label: "Daytime naps", value: form.naps ? { rarely: "Rarely", sometimes: "Sometimes", daily: "Daily" }[form.naps] || form.naps : "Not answered" },
        { label: "Nighttime habits", value: show(form.nightHabits) },
        { label: "Vision, hearing, speech, and devices", value: form.devices.length ? labelMap(DEVICES, form.devices) : "Not answered" },
        { label: "Tips for communicating clearly", value: show(form.communicationTips) },
        {
          label: "Free specialized California telephone (LIC 9158)",
          value: form.specializedPhone ? YESNO[form.specializedPhone] || form.specializedPhone : "Not answered",
        },
      ],
    },
    {
      title: "Memory, personality, and what brings joy",
      note: "For LIC 603A and LIC 625.",
      rows: [
        { label: "Everyday memory and orientation", value: show(form.memoryNotes) },
        { label: "Personality, comfort tips, and triggers", value: show(form.personalityNotes) },
        { label: "Hobbies, interests, and daily joys", value: show(form.hobbies) },
        { label: "Family visits and outings", value: show(form.visits) },
      ],
    },
    {
      title: "Personal belongings and valuables",
      note: "For LIC 621 and the theft and loss policy. The itemized inventory is completed on move-in day.",
      rows: [
        { label: "Items planned for move-in", value: form.belongings.length ? labelMap(BELONGINGS, form.belongings) : "Not answered" },
        { label: "Furniture or special items", value: show(form.furnitureNotes) },
        { label: "Valuables and safekeeping", value: form.valuables ? YESNO[form.valuables] || form.valuables : "Not answered" },
      ],
    },
    {
      title: "Anything else, and who completed this form",
      rows: [
        { label: "Anything else we should know", value: show(form.anythingElse) },
        { label: "Completed by", value: show(form.completedBy.name) },
        { label: "Relationship to resident", value: show(form.completedBy.relationship) },
        { label: "Date", value: show(form.completedBy.date) },
        { label: "Best phone", value: show(form.completedBy.phone) },
        { label: "Best email", value: show(form.completedBy.email) },
      ],
    },
  ];
}

function care(value: CareLevel): string {
  return value ? CARE[value] || value : "Not answered";
}

function pair(name: string, phone: string): string {
  const parts = [name.trim(), phone.trim()].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Not answered";
}

function personLine(person: { name: string; relationship: string; phone: string; address?: string; email?: string }): string {
  const parts = [person.name, person.relationship, person.phone, person.address, person.email]
    .map((part) => (part || "").trim())
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "Not answered";
}

function officeLine(office: Office): string {
  return personLine({
    name: office.name,
    relationship: office.detail,
    phone: office.phone,
  });
}

export function residentFolderName(form: IntakeAnswers): string {
  return form.resident.legalName.trim().replace(/\s+/g, " ");
}
