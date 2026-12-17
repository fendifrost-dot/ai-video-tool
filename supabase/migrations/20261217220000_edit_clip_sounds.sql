-- Voiceovers and sound effects placed in a cut. edit_clips gets two tracks, A3 (voiceover) and A4 (sound effect), and
-- two levels: gain_db is the sound's own, song_duck_db is how many dB the song is lowered while it plays.
--
-- Existing rows are not changed: both columns default to 0, which is "as it was". No policy changes: edit_clips_owner
-- already covers every track.
--
-- Class C (timelines, rendering). Idempotent. Run in the Lovable SQL editor BEFORE the edge redeploys and Publish.
-- Rollback, once no row is on A3 or A4: drop the two columns and put the track check back to ('V1', 'A1', 'A2').

alter table public.edit_clips add column if not exists gain_db double precision not null default 0;
alter table public.edit_clips add column if not exists song_duck_db double precision not null default 0;

alter table public.edit_clips drop constraint if exists edit_clips_track_check;
alter table public.edit_clips
  add constraint edit_clips_track_check check (track in ('V1', 'A1', 'A2', 'A3', 'A4'));

alter table public.edit_clips drop constraint if exists edit_clips_gain_db_check;
alter table public.edit_clips
  add constraint edit_clips_gain_db_check check (gain_db >= -60 and gain_db <= 12);

alter table public.edit_clips drop constraint if exists edit_clips_song_duck_db_check;
alter table public.edit_clips
  add constraint edit_clips_song_duck_db_check check (song_duck_db >= 0 and song_duck_db <= 40);

comment on column public.edit_clips.gain_db is
  'Level of a placed voiceover or sound effect (tracks A3, A4), in dB. 0 = the file as it is. Not used on V1, A1, A2.';
comment on column public.edit_clips.song_duck_db is
  'How many dB the song is lowered while this sound plays. 0 = the song is left alone. Not used on V1, A1, A2.';
