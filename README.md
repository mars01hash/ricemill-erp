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
| Security Guard | `jalal.uddin` |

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
| 5 | AI Intelligence → Risk & fraud | The new low-yield flag is in the alerts with its ৳ value and shift. Tare mismatch and godown shortage cases. Losses by type and shift; 30-day mass balance. | "Theft and waste become visible." |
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

Other screens to open if asked: Cheques, Collections (ageing + SMS reminders), Accounts (P&L, balance sheet, day book), Reports (PDF/Excel export), Government Supply, Contract Milling, Bags (Jute Packaging Act), QC, HR & Payroll, Maintenance & Utilities, Compliance (licence expiry), Security Desk (arrivals, waiting queue, alerts, CCTV wall, QR gate-pass exit scan; sign in as `jalal.uddin`), Gate & Weighbridge (gross/tare weighments, manual override with approval, discrepancy checks, loading verification, gate pass, vehicle and empty-weight history), General Ledger (chart of accounts, vouchers, cash/bank book, trial balance, P&L, balance sheet, cash flow, branch and cost-centre results, period closing), Receivables & Payables (ageing, allocation, bad debts, credit/debit notes, payment schedule), Cash & Bank (transfers, petty cash, bank reconciliation, 30-day cash forecast), Budget & Control, Tax & VAT (Mushak registers, VDS/TDS/AIT, return support), Costing & Profitability (cost per kg/bag/t by batch, variety, product and grade; standard vs actual; landed cost; profit by product, customer, dealer and channel; break-even), Sales (inquiries, quotations, contracts, cash/spot/bulk sales, price engine with floor and margin checks, returns and exchanges, commission), Customers (8 categories, ledger, outstanding), Dealers & Distribution (zones, territories, agreements, targets and incentives, settlement, allocation, distributor stock, performance), Finished Goods & Packing (1–50 kg packs, packing runs with check-weighing, inspection and release, batch numbers, EAN-13 and QR labels, repacking, reconciliation), By-products (bran, broken, husk, dust, ash: grading, pricing, joint-cost allocation, profitability, waste disposal), Parboiling & Drying (soaking tanks, boiler and dryer allocation, temperature/pressure/moisture readings with deviation alerts, re-drying, stage approvals, mass balance and fuel per tonne), QC & lab (samples, full paddy and rice test sheets, grading, inspection approval, supplier quality score, calibration, certificates with QR), Stock & Godowns (lot-wise paddy with silo/bay locations, reservation and FIFO/FEFO issue, pest control, counts and approved adjustments, daily reconciliation, valuation, alerts), Farmers & Suppliers (farmer profiles with NID, land and production history, ledgers, ratings, brokers, agreements), Procurement (requisitions and POs, season targets, market prices, negotiations, returns), AI Intelligence (Bangla/English assistant with voice input; paddy price and seasonal procurement forecasts, supplier price and quality prediction, purchase quantity advice; yield and broken prediction, moisture advice, bottleneck, machine breakdown risk, efficiency; grain inspection from a photo with grading and variety match, lab anomaly detection; sales, demand, dynamic pricing, customer segments, dealer projections, profit and cash forecasts, reorder levels; risk & fraud scan), Master Data & Setup (companies, mills, varieties, grades, units, tax, numbering, approval hierarchy, workflows), Admin (roles matrix, approval rules, audit trail).

## Structure

- `src/lib/seed.ts`: deterministic sample data generator (6 months history + 60 days detail)
- `src/lib/store.ts`: zustand store with all business actions (persisted to localStorage)
- `src/lib/calc.ts`: dashboards, P&L, ageing, drawing power, leakage detection
- `src/lib/domain.ts`: rice mill rules (moisture deduction, yields, milling margin)
- `src/lib/procurement.ts`: supplier ledger, rating, quality price adjustment, purchase approval limits
- `src/lib/setup.ts`: master data and system configuration
- `src/lib/ledger.ts`: chart of accounts, journals derived from every transaction, statements (books go live on the first detail day with opening balances that tie to the sub-ledgers)
- `src/lib/finance.ts`: receivables/payables, bank statement & reconciliation, cash forecast, budgets, tax records
- `src/lib/costing.ts`: cost cards, standards, machine cost, landed cost, profitability, break-even
- `src/lib/commerce.ts`: price engine, dealer targets and incentives, sales seed
- `src/lib/fg.ts`: pack sizes, batch numbers, EAN-13, check-weighing, packed-stock reconciliation
- `src/lib/byproduct.ts`: by-product generation, grading, joint-cost allocation
- `src/lib/parboil.ts`: parboiling units, process standards, deviation checks, mass balance
- `src/lib/qc.ts`: grading, quality score, calibration status
- `src/lib/warehouse.ts`: lot analytics, FIFO/FEFO, reconciliation, warehouse alerts
- `src/lib/gate.ts`: gate visits, weighment checks, gate pass
- `src/lib/ai.ts`: forecasting and prediction (paddy price, procurement, yield and broken, downtime, sales, demand, pricing, customers, dealers, profit, inventory levels) and the risk & fraud scan
- `src/lib/assistant.ts`: Bangla/English business assistant (question → topic + period → answer from the books)
- `src/lib/vision.ts`: grain inspection from a photo (count, broken, chalky, discoloured, foreign, size, colour, variety)
- `src/app/*`: one folder per module

## Not in the demo (Phase 2)

AI: everything runs in the browser on the mill's own data with explainable statistics (regression, smoothing, hazard rates, z-scores); grain inspection is classical image analysis, not a trained network, and needs calibrating against lab results. Phase 2: a server-side Claude model (`claude-opus-5-5`) answering free-form questions by calling the assistant's data functions as tools, and a trained grain classifier.

Real login and security, server database, real SMS gateway, live weighbridge integration (the scale reading is simulated), live CCTV (the camera wall shows stills), separate books per company or mill (they can be set up in Master Data, but all transactions belong to one mill), offline mobile app.
