# TB-ERP: Rice Mill ERP by TechBeez (client demo)

A clickable demo of a rice mill ERP for an automatic rice mill in Bangladesh: parboiled and atap rice, BDT, maund (40 kg), dadon, aratdars, bKash, CC loans and Mushak invoices.
It runs entirely in the browser on six months of generated sample data, so there's no server, database or login.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000.

### Shareable static build

```powershell
npm run build
```

This produces the `out/` folder. Upload it to any static host (Vercel, Netlify, S3, cPanel) or open it with any local static server.

## Rebrand

Edit `src/lib/config.ts`. It holds the product name, client mill name, address, BIN and capacity. Brand colours (TechBeez navy `#0f1d33`, blue `#2563eb`, indigo `#4f5ef0`) live in `src/app/globals.css`; the logo mark is `src/components/logo.tsx` and the favicon `src/app/icon.svg`.

## Before every demo

Click **Reset demo data** in the top bar. It restores the starting data so the story below works the same way every time.

The app opens on the TechBeez-branded **login page**. Sign in with one of the demo accounts below, or click **Demo accounts** on the login page to fill the form. Use **Sign out** in the account menu (top right) to return to it, which makes a good opening for the demo.

## Demo accounts

All accounts share the demo password **`TechBeez@2026`**.

| Role | Username |
|---|---|
| Owner / MD | `nurul.absar` |
| Mill Manager | `kamrul.hasan` |
| Weighbridge Operator | `selim` |
| QC Officer | `nasrin.akter` |
| Accountant | `abu.taher` |
| Sales Officer | `rashed.chowdhury` |
| Godown Keeper | `monir.hossain` |

How sign-in behaves:

- Wrong password: generic "Incorrect username or password". After 3 failures it warns how many attempts are left; after 5 the account locks for 5 minutes.
- Sessions last 8 hours, or 7 days with "Keep me signed in". An expired session returns to the login page with a message.
- The owner can **View as** any role from the account menu without signing out (used in the demo script), manage accounts in **Admin → Users & Roles** (unlock, deactivate, reset password), and everyone can **Change password**.
- Every sign-in, failed attempt, lock, sign-out and password change is written to the **Audit Trail**.

This is demo authentication for the static prototype: accounts and password hashes (salted SHA-256) live in the browser. Phase 2 moves it to a server with database-stored hashes, HTTP-only session cookies and rate limiting. Remove the "Demo accounts" helper on the login page (`DEMO_PASSWORD` in `src/app/login/page.tsx`) before any real deployment.

## Demo script (about 15 minutes)

| # | Screen | What to show | Owner's takeaway |
|---|---|---|---|
| 1 | Dashboard (Owner) | Impact panel: leakage flagged, dues recovered, cheques due, drawing power. Alerts. Profit per batch and per variety. | "I see the whole mill in one screen." |
| 2 | Margin Calculator | Change paddy price ±৳50: BUY / HOLD / DON'T BUY, break-even price, what-if grid. | "I can decide purchases in seconds." |
| 3 | Gate & Weighbridge | New gate entry → **Capture weight** (gross, tare) → Record moisture 16% → automatic deduction → Price & accept (dadon adjusted) → SMS preview pops up → print slip → Pay supplier by bKash. | "No arguments at the gate. Dadon recovers itself." |
| 4 | Production | Record output on the in-progress batch. Lower head rice by ~5% to show the **low-yield flag**. Open the batch to see profit and traceability to lots and suppliers. | "Every batch has a profit figure, and I know who to ask about losses." |
| 5 | Leakage Control | The new flag is on top with its ৳ value and shift. Tare mismatch and godown shortage cases. 30-day reconciliation tab. | "Theft and waste become visible." |
| 6 | Stock & Godowns | Godown fill levels, lot ageing, storage-loss estimate. | "Holding stock has a cost and I can see it." |
| 7 | Sales | Account menu → **View as Sales Officer** → New order (the default dealer is near their limit) → blocked by the credit limit. | "Staff cannot over-extend credit." |
| 8 | Approvals | Account menu → **View as Owner / MD** → approve on the phone mock-up → back in Sales: Deliver (challan) → Invoice (Mushak 6.3) → Collect by bKash or post-dated cheque. | "I approve from my phone." |
| 9 | Bank & CC Loan | Drawing power, utilisation, one-click **stock statement for the bank**. | "The monthly bank report takes one click." |
| 10 | Dashboard | Numbers have moved. Switch to Bangla. Toggle dark mode. Show the role switcher: each role sees only its menus. | "It's built for us." |

### Presenter tips (from rehearsal)

- **Margin Calculator:** ask the owner for *his* paddy price today and type it in. Raising Miniket from ৳1,575 to ৳1,700 flips BUY to DON'T BUY.
- **Gate:** the form preselects the bepari with the most dadon, so the advance adjustment always shows. While the scale digits roll, say "in Phase 2 this reads straight from your weighbridge."
- **Production:** type head rice ~2,500 kg below the default (e.g. 32,000 instead of 34,560). The traceability shows some lots came in above 17% moisture, which explains the breakage.
- **Leakage:** pause and ask "How do you find these today?"
- **Sales:** after invoicing, the order stays on the Open tab today so you can click **Collect** straight away.
- **Bangla:** the dashboard is fully translated. Deeper screens still mix English for smaller labels.

Other screens to open if asked: Cheques, Collections (ageing + SMS reminders), Accounts (P&L, balance sheet, day book), Reports (PDF/Excel export), Government Supply, Contract Milling, Bags (Jute Packaging Act), QC, HR & Payroll, Maintenance & Utilities, Compliance (licence expiry), Admin (roles matrix, approval rules, audit trail).

## Structure

- `src/lib/seed.ts`: deterministic sample data generator (6 months history + 60 days detail)
- `src/lib/store.ts`: zustand store with all business actions (persisted to localStorage)
- `src/lib/calc.ts`: dashboards, P&L, ageing, drawing power, leakage detection
- `src/lib/domain.ts`: rice mill rules (moisture deduction, yields, milling margin)
- `src/app/*`: one folder per module

## Not in the demo (Phase 2)

Real login and security, server database, real SMS gateway, live weighbridge integration, multiple mills or companies, offline mobile app.
