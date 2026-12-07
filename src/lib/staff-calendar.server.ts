import { SITE } from "./site";
import { tourLocalDateTimes } from "./calendar";
import { getSql } from "./db";
import { googleAccessToken } from "./mail.server";
import { formatLongDate, formatTime, todayInFacility } from "./time";

type StaffTour = {
  id: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  partySize: number;
  residentName: string | null;
  notes: string | null;
  tourDate: string;
  tourTime: string;
  tourMinutes: number;
  status: string;
  googleEventId?: string | null;
};

function titleFor(booking: StaffTour) {
  const loved = booking.residentName ? ` (${booking.residentName})` : "";
  const who = `${booking.guestName}${loved}`;
  if (booking.status === "cancelled") return `Tour cancelled — ${who}`;
  if (booking.status === "completed") return `Tour completed — ${who}`;
  if (booking.status === "no_show") return `Tour no-show — ${who}`;
  return `Private tour — ${who}`;
}

function descriptionFor(booking: StaffTour) {
  return [
    `${formatLongDate(booking.tourDate)} at ${formatTime(booking.tourTime)} (${booking.tourMinutes} min).`,
    `Family: ${booking.guestName}`,
    `Loved one: ${booking.residentName || "—"}`,
    `Phone: ${booking.guestPhone}`,
    `Email: ${booking.guestEmail}`,
    `Party size: ${booking.partySize}`,
    booking.notes ? `Notes: ${booking.notes}` : "",
    `Status: ${booking.status}`,
    `wholesomeTourId:${booking.id}`,
    `Desk: ${SITE.tourDeskUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function eventPayload(booking: StaffTour) {
  const { start, end } = tourLocalDateTimes(booking);
  return {
    summary: titleFor(booking),
    location: SITE.address,
    description: descriptionFor(booking),
    start: { dateTime: start, timeZone: SITE.timezone },
    end: { dateTime: end, timeZone: SITE.timezone },
    reminders: {
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 60 },
        { method: "popup", minutes: 24 * 60 },
      ],
    },
    extendedProperties: {
      private: { wholesomeTourId: String(booking.id) },
    },
  };
}

async function calendarFetch(path: string, init: RequestInit) {
  const token = await googleAccessToken();
  const response = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let json: { id?: string; items?: Array<{ id?: string; description?: string }>; error?: { message?: string } } = {};
  try {
    json = text ? (JSON.parse(text) as typeof json) : {};
  } catch {
    json = { error: { message: text.slice(0, 200) } };
  }
  return { ok: response.ok, status: response.status, json };
}

async function findEventId(bookingId: number, known?: string | null) {
  if (known) return known;
  const listed = await calendarFetch(
    `calendars/primary/events?q=${encodeURIComponent(`wholesomeTourId:${bookingId}`)}&singleEvents=true&maxResults=5`,
    { method: "GET" },
  );
  if (!listed.ok) return null;
  const match = (listed.json.items ?? []).find((item) =>
    (item.description ?? "").includes(`wholesomeTourId:${bookingId}`),
  );
  return match?.id ?? null;
}

async function saveEventId(bookingId: number, eventId: string | null) {
  const sql = await getSql();
  await sql`
    update bookings set google_event_id = ${eventId}, updated_at = now()
    where id = ${bookingId}
  `;
}

export async function syncStaffCalendar(booking: StaffTour): Promise<void> {
  try {
    const eventId = await findEventId(booking.id, booking.googleEventId);
    if (booking.status === "cancelled") {
      if (eventId) {
        const del = await calendarFetch(
          `calendars/primary/events/${encodeURIComponent(eventId)}`,
          { method: "DELETE" },
        );
        if (del.ok || del.status === 404 || del.status === 410) {
          await saveEventId(booking.id, null);
        }
      }
      return;
    }

    const body = JSON.stringify(eventPayload(booking));
    if (eventId) {
      const patch = await calendarFetch(
        `calendars/primary/events/${encodeURIComponent(eventId)}`,
        { method: "PATCH", body },
      );
      if (patch.ok) {
        if (eventId !== booking.googleEventId) await saveEventId(booking.id, eventId);
        return;
      }
      if (patch.status !== 404 && patch.status !== 410) {
        throw new Error(patch.json.error?.message || `Calendar update failed (${patch.status})`);
      }
    }

    const created = await calendarFetch("calendars/primary/events", {
      method: "POST",
      body,
    });
    if (!created.ok || !created.json.id) {
      throw new Error(created.json.error?.message || `Calendar create failed (${created.status})`);
    }
    await saveEventId(booking.id, created.json.id);
  } catch (err) {
    console.error("[staff-calendar]", booking.id, err);
  }
}

export async function syncStaffCalendarSafe(
  booking: Omit<StaffTour, "tourMinutes"> & { tourMinutes?: number },
): Promise<void> {
  const minutes = booking.tourMinutes ?? 45;
  await syncStaffCalendar({ ...booking, tourMinutes: minutes });
}

/** Add upcoming visits that are not on the admin calendar yet. Safe to call often. */
export async function backfillStaffCalendar(): Promise<void> {
  try {
    await backfillStaffCalendarNow();
  } catch (err) {
    console.error("[staff-calendar] backfill", err);
  }
}

async function backfillStaffCalendarNow(): Promise<void> {
  const sql = await getSql();
  const today = todayInFacility();
  const settings = await sql<{ tour_minutes: number }>`
    select tour_minutes from availability_settings where id = 1
  `;
  const tourMinutes = settings[0]?.tour_minutes ?? 45;
  const rows = await sql<{
    id: number;
    guest_name: string;
    guest_email: string;
    guest_phone: string;
    party_size: number;
    resident_name: string | null;
    notes: string | null;
    tour_date: string;
    tour_time: string;
    status: string;
    google_event_id: string | null;
  }>`
    select id, guest_name, guest_email, guest_phone, party_size, resident_name, notes,
           tour_date::text as tour_date, tour_time, status, google_event_id
    from bookings
    where tour_date >= ${today}
      and status in ('pending', 'confirmed')
  `;
  for (const row of rows) {
    await syncStaffCalendar({
      id: row.id,
      guestName: row.guest_name,
      guestEmail: row.guest_email,
      guestPhone: row.guest_phone,
      partySize: row.party_size,
      residentName: row.resident_name,
      notes: row.notes,
      tourDate: String(row.tour_date).slice(0, 10),
      tourTime: String(row.tour_time).slice(0, 5),
      tourMinutes,
      status: row.status,
      googleEventId: row.google_event_id,
    });
  }
}
