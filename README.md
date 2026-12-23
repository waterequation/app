# Water Equation invoicing

Quotations, proforma invoices, sales orders, delivery notes and invoices for Water Equation & Solar System Ltd: create, edit, search, bulk change and bulk delete, download as PDF, and send to a customer on WhatsApp. Works with and without internet, in the browser and as an Android app. React (Vite) with Supabase for sign-in and data. Runs at `https://app.waterequationsolar.com`.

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

A ready-built copy can also be uploaded by hand: put everything inside `out/` in the folder of the address.

## Offline

- The web app keeps itself on the device after the first visit (`sw.js`, written by `vite.config.ts`). The Android app has everything inside it.
- `src/lib/store.ts` keeps documents, customers, products and settings on the device. A change is saved there first, then sent to Supabase when it can be reached. The last change to a record wins.
- Without internet a document gets a number only that device gives out, like `INV-20261223-K7MX1`. It stays that way, because the customer may already have it.
- Settings and staff access need internet. Signing out removes the data from the device.

## Android app

- `android/` is a Capacitor project around the same web code. `FilesPlugin.java` passes the PDF to WhatsApp, a PDF viewer or Downloads.
- `.github/workflows/android.yml` builds it on every push to `main` and puts it under Releases.
- To have GitHub sign it, add two repository secrets: `ANDROID_KEYSTORE_BASE64` (the `.p12` key file as base64) and `ANDROID_KEYSTORE_PASSWORD`. Always use the same key, or phones refuse the update. Never put the key in this repository.

## Windows app

- `desktop/` is an Electron program around the same web code (`out/` is copied to `desktop/app/`).
- `.github/workflows/windows.yml` builds `Water-Equation-Setup.exe` on every push to `main`, installs and starts it on Windows as a test, and publishes it as the latest release. Installed programs update from there.
- It is not signed with a paid certificate, so Windows shows a blue warning the first time.
- To try it: `npm run build && rm -rf desktop/app && cp -r out desktop/app && cd desktop && npm install && npm start`.

## Install app page

Super admins see "Install app" in the menu (`src/GetApps.tsx`). Windows comes from the latest release. Android comes from `downloads/water-equation.apk` (signed), and `downloads/version.json` holds its build number, which tells phones an update is ready. After a new Android build, replace both. Changing `downloads/` does not start a build.

## Who can open it

Only confirmed emails in `public.staff`. The rules are in the database (`supabase/migrations/`), so the public key in the code gives no access by itself. Staff work with documents, customers and products. Super admins also manage settings and access. Add people under Settings, Staff access. On a new Supabase project, add the first one in the SQL editor: `insert into public.staff (email, role) values ('you@example.com', 'super admin');`

## How it works

- Document types are described once, in `src/lib/kinds.ts`: quotations, proforma invoices, sales orders, delivery notes and invoices. Any of them can be made from an earlier one, and keeps its number as a reference.
- The database works out totals and gives numbers (`WES-`, `PRO-`, `SO-`, `DN-` and `INV-`, then date and count). Deleted numbers are not reused.
- Invoice status follows the amount paid.
- "Send via WhatsApp" gives the real PDF, not a link. On a computer it downloads the PDF and opens the customer's chat, ready to attach. On a phone it opens the share menu with the PDF attached. WhatsApp does not let websites attach a file to a chosen chat.
- Each document keeps its own ticks and words for the PDF (`documents.layout`). The starting ones are in Settings. The list of parts is in `src/lib/layout.ts`.
- Company, payment and wording defaults are in Settings, not in this repository.
- PDF layout: `src/lib/pdf.ts`.
