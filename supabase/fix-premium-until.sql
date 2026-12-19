-- Aligne public.profiles sur un seul nom de colonne : premium_until.
-- Corrige une table créée avec l'ancien nom `plan_expires_at`. À exécuter dans Supabase
-- (SQL Editor), idéalement AVANT profiles.sql / payments.sql, mais l'ordre n'est pas bloquant.
-- Rejouable sans danger : sans `plan_expires_at`, il ne fait rien (ou crée premium_until si absente).
--
-- Sans perte de données :
--   - seule `plan_expires_at` existe  -> renommée en `premium_until` (valeurs conservées) ;
--   - les deux existent (profiles.sql a déjà ajouté une `premium_until` vide) -> on fusionne
--     (la date la plus tardive des deux) puis on supprime l'ancienne ;
--   - le type est ramené à timestamptz (une colonne `timestamp` est lue comme de l'UTC).

do $$
declare
  has_old boolean;
  has_new boolean;
  old_type text;
begin
  if to_regclass('public.profiles') is null then
    raise notice 'public.profiles n''existe pas : rien à corriger (exécuter profiles.sql).';
    return;
  end if;

  select exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'plan_expires_at'),
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'premium_until')
    into has_old, has_new;

  if has_old and not has_new then
    alter table public.profiles rename column plan_expires_at to premium_until;
    raise notice 'plan_expires_at renommée en premium_until.';
  elsif has_old and has_new then
    -- On normalise d'abord le type de l'ancienne colonne, puis on fusionne.
    select data_type into old_type from information_schema.columns
     where table_schema = 'public' and table_name = 'profiles' and column_name = 'plan_expires_at';
    if old_type = 'timestamp without time zone' then
      alter table public.profiles
        alter column plan_expires_at type timestamptz using plan_expires_at at time zone 'UTC';
    end if;
    update public.profiles
       set premium_until = greatest(premium_until, plan_expires_at)
     where plan_expires_at is not null;
    alter table public.profiles drop column plan_expires_at;
    raise notice 'plan_expires_at fusionnée dans premium_until puis supprimée.';
  elsif not has_new then
    alter table public.profiles add column premium_until timestamptz;
    raise notice 'premium_until créée (aucune ancienne colonne trouvée).';
  end if;

  -- Une colonne premium_until existante mais de type `timestamp` : on la passe en timestamptz.
  select data_type into old_type from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name = 'premium_until';
  if old_type = 'timestamp without time zone' then
    alter table public.profiles
      alter column premium_until type timestamptz using premium_until at time zone 'UTC';
  end if;
end;
$$;
