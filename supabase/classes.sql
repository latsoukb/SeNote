-- Classes JokkoNote : école, matière, classe et code unique donné par le serveur.
-- À exécuter APRÈS roles.sql et messages.sql. Rejouable sans danger.
--
--  • Un seul code par classe, lisible (MATH-3EA-K7PMXQ) : les élèves le saisissent dans SeNote (avec ou
--    sans tirets), la messagerie s'en sert aussi. Unique pour toutes les écoles : vérifié dans les deux
--    tables, retiré au sort en cas de collision.
--  • Les classes créées avant gardent leur nom et leurs codes : rien n'est modifié.

alter table public.school_classes add column if not exists school text;
alter table public.school_classes add column if not exists subject text;
alter table public.school_classes add column if not exists class_label text;
alter table public.jokko_rooms add column if not exists school text;
alter table public.jokko_rooms add column if not exists subject text;
alter table public.jokko_rooms add column if not exists class_label text;

-- Début lisible d'un code : lettres et chiffres sans accents.
create or replace function public._code_part(p text, p_length integer) returns text
language sql immutable set search_path = '' as $$
  select left(regexp_replace(upper(translate(coalesce(p, ''),
    'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '[^A-Z0-9]', '', 'g'), p_length);
$$;

-- Six caractères au sort, sans 0/O ni 1/I (octets 0 à 5 d'un identifiant aléatoire : entièrement aléatoires).
create or replace function public._random_suffix() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  hex text := replace(gen_random_uuid()::text, '-', '');
  out_ text := '';
begin
  for i in 0..5 loop
    out_ := out_ || substr(alphabet, 1 + (('x' || substr(hex, 1 + 2 * i, 2))::bit(8)::int % 32), 1);
  end loop;
  return out_;
end;
$$;

create or replace function public._class_code_taken(p_plain text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_classes c
                  where c.join_code = p_plain or replace(c.sync_id, '-', '') = p_plain)
      or exists (select 1 from public.jokko_rooms r where replace(r.class_id, '-', '') = p_plain);
$$;

create or replace function public.jokko_class_new(
  p_school text, p_subject text, p_class text, p_level text default null, p_series text default null,
  p_session text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_teacher text := public._jokko_teacher(p_session);
  v_uid uuid := auth.uid();
  v_school text := left(btrim(regexp_replace(coalesce(p_school, ''), '\s+', ' ', 'g')), 120);
  v_subject text := left(btrim(regexp_replace(coalesce(p_subject, ''), '\s+', ' ', 'g')), 60);
  v_class text := left(btrim(regexp_replace(coalesce(p_class, ''), '\s+', ' ', 'g')), 30);
  v_level text := nullif(p_level, '');
  v_series text := case when p_level in ('2nde', '1re', 'tle') then nullif(p_series, '') end;
  v_name text;
  v_code text;
  v_plain text;
  v_prefix text;
begin
  if char_length(v_school) < 2 or char_length(v_subject) < 2 or v_class = '' then raise exception 'invalid'; end if;
  if (select count(*) from public.jokko_rooms r
       where r.teacher_id = v_teacher and r.created_at > now() - interval '1 day') >= 40 then
    raise exception 'rate_limited';
  end if;
  v_name := left(v_subject || ' ' || v_class, 80);
  v_prefix := coalesce(nullif(public._code_part(v_subject, 4), ''), 'CLAS') || '-'
              || coalesce(nullif(public._code_part(v_class, 4), ''), 'A') || '-';

  for attempt in 1..20 loop
    v_code := v_prefix || public._random_suffix();
    v_plain := replace(v_code, '-', '');
    continue when public._class_code_taken(v_plain);
    begin
      insert into public.jokko_rooms (class_id, name, teacher_id, school, subject, class_label)
      values (v_code, v_name, v_teacher, v_school, v_subject, v_class);
      -- Compte Google validé : la classe existe aussi dans SeNote (élèves, devoirs, notes).
      if v_uid is not null and public._is_teacher(v_uid) then
        insert into public.school_classes (teacher_id, sync_id, name, level, series, join_code, school, subject, class_label)
        values (v_uid, v_code, v_name, v_level, v_series, v_plain, v_school, v_subject, v_class);
      end if;
      return jsonb_build_object('code', v_code, 'name', v_name, 'school', v_school, 'subject', v_subject,
                                'class_label', v_class, 'level', v_level, 'series', v_series);
    exception when unique_violation then
      null; -- pris à l'instant par un autre professeur : nouveau tirage
    end;
  end loop;
  raise exception 'no_code';
end;
$$;

-- École, matière et classe de MES classes (les anciennes n'en ont pas).
create or replace function public.teacher_class_details() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not public._is_teacher(v_uid) then raise exception 'not_a_teacher'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('sync_id', c.sync_id, 'school', c.school,
                                                       'subject', c.subject, 'class_label', c.class_label)), '[]'::jsonb)
            from public.school_classes c where c.teacher_id = v_uid and c.school is not null);
end;
$$;

revoke all on function public._code_part(text, integer), public._random_suffix(), public._class_code_taken(text),
  public.jokko_class_new(text, text, text, text, text, text), public.teacher_class_details()
  from public, anon, authenticated;
-- Les anciens comptes JokkoNote à identifiant passent sans session Supabase : la fonction vérifie leur jeton.
grant execute on function public.jokko_class_new(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.teacher_class_details() to authenticated;
