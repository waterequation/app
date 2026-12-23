-- Proforma invoices, sales orders and delivery notes, next to quotations and invoices.
alter table public.documents drop constraint documents_kind_check;
alter table public.documents add constraint documents_kind_check
  check (kind in ('quotation','proforma','sales_order','delivery_note','invoice'));
alter table public.documents drop constraint documents_status_check;
alter table public.documents add constraint documents_status_check
  check (status in ('draft','sent','accepted','declined','confirmed','delivered','cancelled','unpaid','part paid','paid'));
-- The customer's own order number, such as an LPO. quotation_id and quotation_number point to whichever document this one was made from.
alter table public.documents add column customer_ref text not null default '';

create function private.number_start(doc_kind text) returns text
language sql immutable set search_path = '' as $$
  select case doc_kind when 'quotation' then 'WES-' when 'proforma' then 'PRO-' when 'sales_order' then 'SO-'
    when 'delivery_note' then 'DN-' when 'invoice' then 'INV-' end;
$$;
revoke all on function private.number_start(text) from public, anon;

create or replace function private.document_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int; gross numeric; allowed text[];
begin
  if tg_op = 'INSERT' and coalesce(trim(new.number), '') = '' then
    loop
      insert into private.counters as c values (new.kind, new.doc_date, 1)
        on conflict (kind, day) do update set last = c.last + 1 returning last into n;
      new.number := private.number_start(new.kind) || to_char(new.doc_date, 'YYYYMMDD') || '-' || case when n < 10 then '0' else '' end || n;
      exit when not exists (select 1 from public.documents d where d.number = new.number);
    end loop;
  end if;
  if exists (select 1 from jsonb_array_elements(new.items) i
      where coalesce(trim(i->>'description'), '') = '' or (i->>'qty')::numeric <= 0 or (i->>'price')::numeric < 0
         or i->>'qty' is null or i->>'price' is null) then
    raise exception 'Each item needs a description, a quantity above 0 and a price.';
  end if;
  select sum(round((i->>'qty')::numeric * (i->>'price')::numeric, 2)) into gross
    from jsonb_array_elements(new.items) i;
  if new.vat_inclusive then
    new.vat := round(gross * new.vat_rate / (100 + new.vat_rate), 2);
    new.subtotal := gross - new.vat;
  else
    new.subtotal := gross;
    new.vat := round(gross * new.vat_rate / 100, 2);
  end if;
  new.total := new.subtotal + new.vat;
  if new.kind = 'invoice' then
    new.status := case when new.amount_paid >= new.total then 'paid'
      when new.amount_paid > 0 then 'part paid' else 'unpaid' end;
  else
    new.amount_paid := 0;
    allowed := case new.kind when 'sales_order' then array['draft','sent','confirmed','delivered','cancelled']
      when 'delivery_note' then array['draft','sent','delivered'] else array['draft','sent','accepted','declined'] end;
    if not (new.status = any (allowed)) then new.status := 'draft'; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.next_number(doc_kind text, doc_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare n int; result text;
begin
  if not private.is_staff() then raise exception 'You do not have access.' using errcode = '42501'; end if;
  if private.number_start(doc_kind) is null or doc_day is null then raise exception 'Not a known document.'; end if;
  loop
    insert into private.counters as c values (doc_kind, doc_day, 1)
      on conflict (kind, day) do update set last = c.last + 1 returning last into n;
    result := private.number_start(doc_kind) || to_char(doc_day, 'YYYYMMDD') || '-' || case when n < 10 then '0' else '' end || n;
    exit when not exists (select 1 from public.documents d where d.number = result);
  end loop;
  return result;
end $$;
