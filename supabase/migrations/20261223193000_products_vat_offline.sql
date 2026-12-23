alter table public.products
  add column vat_included boolean not null default false,
  add column category text not null default '',
  add column brand text not null default '',
  add column stock numeric(12,2),
  add column notes text not null default '';

-- True when the item prices already contain VAT.
alter table public.documents add column vat_inclusive boolean not null default false;

create or replace function private.document_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int; gross numeric;
begin
  if tg_op = 'INSERT' and coalesce(trim(new.number), '') = '' then
    loop
      insert into private.counters as c values (new.kind, new.doc_date, 1)
        on conflict (kind, day) do update set last = c.last + 1 returning last into n;
      new.number := case new.kind when 'invoice' then 'INV-' else 'WES-' end
        || to_char(new.doc_date, 'YYYYMMDD') || '-' || case when n < 10 then '0' else '' end || n;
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
    if new.status not in ('draft','sent','accepted','declined') then new.status := 'draft'; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Hands out the next number before a document is saved, so the app can save on the device first.
create function public.next_number(doc_kind text, doc_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare n int; result text;
begin
  if not private.is_staff() then raise exception 'You do not have access.' using errcode = '42501'; end if;
  if doc_kind is null or doc_kind not in ('quotation', 'invoice') or doc_day is null then raise exception 'Not a quotation or invoice.'; end if;
  loop
    insert into private.counters as c values (doc_kind, doc_day, 1)
      on conflict (kind, day) do update set last = c.last + 1 returning last into n;
    result := case doc_kind when 'invoice' then 'INV-' else 'WES-' end
      || to_char(doc_day, 'YYYYMMDD') || '-' || case when n < 10 then '0' else '' end || n;
    exit when not exists (select 1 from public.documents d where d.number = result);
  end loop;
  return result;
end $$;
revoke all on function public.next_number(text, date) from public, anon;
grant execute on function public.next_number(text, date) to authenticated;
