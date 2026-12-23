-- Family intake questionnaires. Answers and uploads stay on the server.
-- SSN is stored separately as ciphertext, never in the JSON answers.

create table if not exists intake_submissions (
  id serial primary key,
  resident_name text not null,
  preferred_name text,
  contact_name text,
  contact_phone text,
  payload text not null,
  ssn_ciphertext text,
  drive_folder_url text,
  drive_status text not null default 'pending',
  drive_error text,
  created_at timestamptz not null default now()
);

create index if not exists intake_submissions_created_idx
  on intake_submissions (created_at desc);

create table if not exists intake_files (
  id serial primary key,
  submission_id integer not null references intake_submissions (id) on delete cascade,
  kind text not null,
  file_name text not null,
  mime_type text not null,
  byte_size integer not null,
  content_base64 text not null,
  created_at timestamptz not null default now()
);

create index if not exists intake_files_submission_idx
  on intake_files (submission_id);

create table if not exists drive_oauth (
  id integer primary key,
  refresh_token text not null,
  mailbox text,
  updated_at timestamptz not null default now()
);
