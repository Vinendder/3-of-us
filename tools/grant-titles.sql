-- Give a player titles by hand. Run in Supabase → SQL Editor (AFTER supabase-setup.sql has been run).
-- Change the username, and the list if you only want some of them.
update public.players
   set granted_titles = array['sparkborn', 'neon_revenant', 'crimson_outlaw', 'voidstrider', 'solar_wraith',
                              'starforged', 'hollow_crown', 'eclipsed_sovereign', 'astral_executioner',
                              'freedom_unbound', 'omniversal_rupture', 'godfall', 'point_null']
 where username = 'bassi_boy';

-- To take them away again:
-- update public.players set granted_titles = '{}' where username = 'bassi_boy';
