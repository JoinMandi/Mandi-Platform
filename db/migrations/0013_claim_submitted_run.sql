-- Up Migration
-- A submitted run stays immutable, with one exception: linking it to her new
-- account (claimVisitorRuns). That update may only set user_id from null to a
-- user and must leave every other column as it was. Its items are unchanged
-- (web.protect_submitted_item still refuses every update).
create or replace function web.protect_submitted_run()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'submitted' then
    if old.user_id is null
       and new.user_id is not null
       and (to_jsonb(new) - 'user_id') = (to_jsonb(old) - 'user_id') then
      return new;
    end if;
    raise exception 'questionnaire run % is submitted and immutable', old.id;
  end if;
  return new;
end;
$$;

-- Down Migration
create or replace function web.protect_submitted_run()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'submitted' then
    raise exception 'questionnaire run % is submitted and immutable', old.id;
  end if;
  return new;
end;
$$;
