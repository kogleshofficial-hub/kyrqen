-- Align the live enterprise organization roles with Kyrqen's authenticated workflow.
-- Existing policies and RPCs continue to enforce tenant membership. This migration
-- only grants the junior-clerk upload path and lets senior operators record the
-- already-audited ISO 6346 override that the operational role is expected to own.

do $migration$
begin
  if not exists (
    select 1
    from pg_catalog.pg_type t
    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
    join pg_catalog.pg_enum e on e.enumtypid = t.oid
    where n.nspname = 'public'
      and t.typname = 'organization_role'
      and e.enumlabel = 'compliance_auditor'
  ) then
    alter type public.organization_role add value 'compliance_auditor';
  end if;
end;
$migration$;

do $migration$
declare
  v_register_function regprocedure :=
    pg_catalog.to_regprocedure('private.register_kyrqen_document_upload_impl(uuid,uuid,text,text,bigint,text,text)');
  v_approval_function regprocedure :=
    pg_catalog.to_regprocedure('private.approve_shipment_draft_impl(uuid,text)');
  v_definition text;
  v_old_clause text;
  v_new_clause text;
  v_occurrences integer;
begin
  if v_register_function is null or v_approval_function is null then
    raise exception 'Expected private Kyrqen upload and approval RPC implementations were not found; no role permissions were changed.';
  end if;

  -- Permit junior_clerk in the upload-registration RPC. The role is already
  -- restricted by the document and Storage INSERT policies, and has no
  -- approval/decision permissions in the other RPCs.
  v_definition := pg_catalog.pg_get_functiondef(v_register_function);
  v_old_clause := $$array['owner', 'admin', 'ops']::public.organization_role[]$$;
  v_new_clause := $$array['owner', 'admin', 'ops', 'junior_clerk']::public.organization_role[]$$;
  v_occurrences := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old_clause, ''))
  ) / pg_catalog.length(v_old_clause);

  if v_occurrences = 1 then
    execute pg_catalog.replace(v_definition, v_old_clause, v_new_clause);
  elsif v_occurrences = 0 and pg_catalog.strpos(v_definition, v_new_clause) > 0 then
    null; -- Already aligned; safe to re-run.
  else
    raise exception 'Unexpected upload RPC definition. Expected exactly one original role check; found %.', v_occurrences;
  end if;

  -- Senior operators may override an invalid container check digit only with
  -- a reason; the existing transaction appends the override to the audit ledger.
  v_definition := pg_catalog.pg_get_functiondef(v_approval_function);
  v_old_clause := $$if v_role not in ('owner', 'admin', 'org_admin') then$$;
  v_new_clause := $$if v_role not in ('owner', 'admin', 'org_admin', 'ops', 'senior_operator') then$$;
  v_occurrences := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old_clause, ''))
  ) / pg_catalog.length(v_old_clause);

  if v_occurrences = 1 then
    execute pg_catalog.replace(v_definition, v_old_clause, v_new_clause);
  elsif v_occurrences = 0 and pg_catalog.strpos(v_definition, v_new_clause) > 0 then
    null; -- Already aligned; safe to re-run.
  else
    raise exception 'Unexpected approval RPC definition. Expected exactly one override-role check; found %.', v_occurrences;
  end if;
end;
$migration$;
