-- LOOMA seed: configuration values and operational notes.
-- The initial migration already inserts these settings; this file keeps them reproducible for fresh databases.

insert into public.app_settings (key, value, description) values
  ('welcome_grant', '100', 'Points granted once when a new account finishes onboarding'),
  ('moment_award', '10', 'Points for an approved original moment'),
  ('reaction_award', '2', 'Points to the author for each new genuine reaction from another user'),
  ('daily_earn_cap', '100', 'Maximum points a user can earn per day'),
  ('gift_costs', '{"rose": 10, "sunflower": 25, "bouquet": 50}', 'Virtual gift prices in points'),
  ('upload_daily_limit', '5', 'Maximum moments a user can publish per day'),
  ('request_daily_limit', '10', 'Maximum message requests a user can start per day'),
  ('message_daily_limit', '60', 'Maximum messages a user can send per day'),
  ('moment_ttl_hours', '48', 'Hours a moment stays live'),
  ('banned_terms', '["http://", "https://", "www.", "whatsapp", "telegram", "snapchat", "kik", "onlyfans"]', 'Terms that send content to review or hide it')
on conflict (key) do update set value = excluded.value, description = excluded.description;

-- Promote the first moderator after they finish onboarding (replace the username):
--   update public.profiles set role = 'admin' where username = 'your_username';

-- No demo or mock users are seeded on purpose. All content comes from real signed-up accounts.
