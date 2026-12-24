-- SeNote : retrait des cahiers de Supabase (ils sont sur le Google Drive de chaque utilisateur).
-- NE PAS exécuter tout de suite : seulement quand la version « Drive » est déployée partout et que les
-- utilisateurs ont eu le temps d'ouvrir l'application et de connecter Drive (la migration lit ces tables).

-- ── Étape 1 (sans perte) : plus personne n'écrit, y compris une ancienne version de l'application.
-- La lecture reste possible pour les migrations en retard. Annulable avec les « grant » de notebooks.sql.
revoke execute on function public.push_notebook(text, jsonb, boolean, bigint, bigint, integer) from authenticated;
revoke execute on function public.delete_notebook(text, integer) from authenticated;
revoke execute on function public.push_folder(text, jsonb, bigint, integer) from authenticated;
revoke execute on function public.delete_folder(text, integer) from authenticated;
drop policy if exists "senote_images_insert_own" on storage.objects;
drop policy if exists "senote_images_update_own" on storage.objects;

-- ── Étape 2 (IRRÉVERSIBLE, libère la place) : à décommenter plus tard. Tout cahier d'un utilisateur
-- qui n'a jamais connecté Drive et n'a plus l'ancien appareil est alors définitivement perdu.
-- delete from public.notebooks;
-- delete from public.folders;
-- Les fichiers du stockage « senote-images » se vident depuis le tableau de bord (Storage → senote-images).
