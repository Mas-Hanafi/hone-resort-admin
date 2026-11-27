<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/hone-wordmark-white.svg">
    <img src="docs/brand/hone-wordmark-black.svg" alt="H'ONE" height="48">
  </picture>
</p>

# H One Resort admin panel

The back office for the [H One Resort website and booking engine](https://github.com/Mas-Hanafi/hone-resort-website). Owners, sales staff and front office staff use it to set prices, manage bookings, issue vouchers and edit the content that appears on the public site.

Both apps share one Supabase project. The admin talks to it directly with the staff member's login, and row level security plus SQL functions decide what each role can read and change.

## What it does

- Price calendar. Edit the rate for any room type and day, and see availability at a glance. Manual prices override rule sets, which override the base price of a period.
- Bookings. Search, filter, sort and export to CSV. Open a booking to see its payment attempts, mark it checked in, record a no-show, cancel it, or create a payment link for a guest who booked by phone.
- Today. The front desk screen: arrivals to check in with a room number and guarantee, departures to check out, guests in house, overdue arrivals and a room board. It updates live through Supabase Realtime.
- Vouchers. Percentage or fixed discounts that apply to nights inside a stay period, with room filters, a minimum number of nights and a usage quota. Sales staff can create vouchers up to a discount ceiling that the owner sets.
- Rules and inventory. Booking rules, public holidays, room units and per-day stock.
- Content. Pricelist periods, rooms, gallery uploads, signature experiences, meeting packages and site settings. Gallery uploads go to Cloudflare R2 through a small serverless function that signs the request with AWS Signature V4.
- Reports. Payment reports and a guest behaviour report, plus a history log of who changed what.
- Roles. `owner`, `sales` and `front_office`, enforced in the database.
- Indonesian and English interface.

## Stack

React 19, TypeScript, Vite, Tailwind CSS 4, Supabase (Auth and Postgres), react-day-picker, Phosphor icons, and one Vercel function for R2 uploads. Linting uses oxlint.

## Run it locally

You need Node 24 and a Supabase project that has the website repository's migrations applied.

```bash
npm ci
cp .env.example .env.local   # fill in the Supabase URL and key
npm run dev                  # http://localhost:5174
```

Create your first admin by adding a user in the Supabase Auth dashboard, then add that user to `private.admins` with the `owner` role. The steps are in the website repository's README.

```bash
npm run build                # type check and production build
node api/_sigv4.check.ts     # checks the R2 request signer
```

## Configuration

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` | browser and upload function | Supabase project URL and publishable key |
| `VITE_WEB_URL` | browser | public site URL, used to build the payment links you send to guests |
| `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_URL` | `api/galeri-upload.ts` | Cloudflare R2 bucket for gallery photos |

Use the publishable key only. Never put a service role key in a `VITE_` variable.

## Layout

```
src/
  modules/        one file per screen (Kalender, Booking, Voucher, Laporan, ...)
  i18n.tsx        Indonesian and English strings
  supabase.ts     client setup
api/
  galeri-upload.ts   signed upload to R2
  _sigv4.ts          AWS Signature V4 signer, with a check script
```

## Status and limits

- The screens were built against a staging Supabase project and clicked through by hand. There is no automated UI test suite.
- Only the R2 signer has a script check. Everything else depends on the database functions from the website repository.
- The Indonesian labels in the code (`Kalender`, `Inventori`, `Riwayat`) are the product's working language.

## License

Code: [MIT](LICENSE). The H'ONE name and logo are the project's brand identity and are not covered by the MIT license; forks should use their own name and logo.
