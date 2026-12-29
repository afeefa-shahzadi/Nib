-- Set when the author edits their response; shown as "edited".
alter table public.piece_responses add column if not exists edited_at timestamptz;
