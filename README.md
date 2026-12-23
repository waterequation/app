# Water Equation invoicing

Quotations and invoices for Water Equation & Solar System Ltd: create, edit, search, bulk change and bulk delete, download as PDF, and send to a customer on WhatsApp. React app (Vite) with Supabase for sign-in and data. Runs at `https://app.waterequationsolar.com`.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # checks types, then writes the site to out/
npm start        # serves out/
```

## Go live

Any static host works. On HostAfrica HCode, use the same set-up as the shop: branch `main`, build `npm run build`, serve `out/`.

1. Add `app.waterequationsolar.com` to the new HCode app, and create the DNS record it asks for.
2. Supabase, Authentication, URL Configuration: set the Site URL to `https://app.waterequationsolar.com` and add `https://app.waterequationsolar.com/**` to the redirect list.
3. Keep "Confirm email" switched on. Access depends on it.
4. Supabase, Authentication, SMTP: add an email sender before inviting more staff. The built-in one is only for testing.

## Who can open it

Only confirmed emails in `public.staff`. The rules are in the database (`supabase/migrations/`), so the public key in the code gives no access by itself. Staff work with documents, customers and products. Super admins also manage settings and access. Add people under Settings, Staff access. On a new Supabase project, add the first one in the SQL editor: `insert into public.staff (email, role) values ('you@example.com', 'super admin');`

## How it works

- The database works out totals and gives numbers (`WES-` and `INV-`, then date and count). Deleted numbers are not reused.
- Invoice status follows the amount paid.
- "Send via WhatsApp" gives the real PDF, not a link. On a computer it downloads the PDF and opens the customer's chat, ready to attach. On a phone it opens the share menu with the PDF attached. WhatsApp does not let websites attach a file to a chosen chat.
- Each document keeps its own ticks and words for the PDF (`documents.layout`). The starting ones are in Settings. The list of parts is in `src/lib/layout.ts`.
- Company, payment and wording defaults are in Settings, not in this repository.
- PDF layout: `src/lib/pdf.ts`.
