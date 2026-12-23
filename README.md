# Water Equation invoicing

Quotations and invoices for Water Equation & Solar System Ltd: create, edit, search, bulk change and bulk delete, download as PDF, and send to a customer on WhatsApp. React app (Vite) with Supabase for sign-in, data and PDF storage. Runs at `https://app.waterequationsolar.com`.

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

Only confirmed emails in `public.staff`. The rules are in the database (`supabase/migrations/`), so the public key in the code gives no access by itself. Add people under Settings, Staff access. On a new Supabase project, add the first one in the SQL editor: `insert into public.staff values ('you@example.com');`

## How it works

- The database works out totals and gives numbers (`WES-` and `INV-`, then date and count). Deleted numbers are not reused.
- Invoice status follows the amount paid.
- "Send via WhatsApp" stores the PDF privately, makes a link that works for 30 days, and opens a WhatsApp chat with the message ready. WhatsApp does not let websites attach files to a chat, so the PDF goes as a link.
- Company, payment and wording defaults are in Settings, not in this repository.
- PDF layout: `src/lib/pdf.ts`.
