-- Quotations and invoices. Only confirmed emails listed in public.staff can read or change anything.
create schema if not exists private;

create table public.staff (
  email text primary key check (email = lower(trim(email)) and position('@' in email) > 1),
  created_at timestamptz not null default now()
);

create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u join public.staff s on s.email = lower(u.email)
    where u.id = (select auth.uid()) and u.email_confirmed_at is not null
  );
$$;

create table public.settings (
  id int primary key default 1 check (id = 1),
  company jsonb not null default '{}',
  defaults jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  price numeric(14,2) not null default 0 check (price >= 0),
  created_at timestamptz not null default now()
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('quotation','invoice')),
  number text not null unique,
  doc_date date not null default (now() at time zone 'Africa/Nairobi')::date,
  valid_days int check (valid_days between 1 and 365),
  due_date date,
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','declined','unpaid','part paid','paid')),
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) > 0),
  customer_phone text not null default '',
  customer_email text not null default '',
  customer_address text not null default '',
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  vat_rate numeric(5,2) not null default 16 check (vat_rate between 0 and 100),
  subtotal numeric(14,2) not null default 0,
  vat numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  intro text not null default '',
  closing text not null default '',
  terms text not null default '',
  remarks text not null default '',
  prepared_by text not null default '',
  quotation_id uuid references public.documents(id) on delete set null,
  quotation_number text not null default '',
  sent_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (amount_paid <= total)
);
create index documents_kind_date on public.documents (kind, doc_date desc, created_at desc);
create index documents_customer on public.documents (customer_id);
create index documents_quotation on public.documents (quotation_id);
create index documents_created_by on public.documents (created_by);

-- The last number used per day. A deleted number is never given out again.
create table private.counters (kind text, day date, last int not null, primary key (kind, day));

create function private.document_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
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
  select sum(round((i->>'qty')::numeric * (i->>'price')::numeric, 2)) into new.subtotal
    from jsonb_array_elements(new.items) i;
  new.vat := round(new.subtotal * new.vat_rate / 100, 2);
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

create trigger document_before_write before insert or update on public.documents
  for each row execute function private.document_before_write();

-- Never leave the app without anyone who can open it.
create function private.keep_one_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.staff) then raise exception 'At least one person must keep access.'; end if;
  return null;
end $$;
create trigger keep_one_staff after delete on public.staff
  for each statement execute function private.keep_one_staff();

revoke all on schema private from public, anon;
revoke all on all functions in schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;
revoke all on private.counters from public, anon, authenticated;

alter table private.counters enable row level security;
alter table public.staff enable row level security;
alter table public.settings enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.documents enable row level security;

revoke all on public.staff, public.settings, public.customers, public.products, public.documents from anon, authenticated;
grant select, insert, delete on public.staff to authenticated;
grant select, update on public.settings to authenticated;
grant select, insert, update, delete on public.customers, public.products, public.documents to authenticated;

create policy staff_all on public.staff for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy staff_all on public.settings for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy staff_all on public.customers for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy staff_all on public.products for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy staff_all on public.documents for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

insert into public.settings (id) values (1);

-- Private store for the PDFs. Customers open them through a signed link that expires.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('documents', 'documents', false, 5242880, array['application/pdf']);
create policy staff_documents on storage.objects for all to authenticated
  using (bucket_id = 'documents' and (select private.is_staff()))
  with check (bucket_id = 'documents' and (select private.is_staff()));
