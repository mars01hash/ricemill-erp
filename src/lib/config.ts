// Branding and tenant settings. Change these to rebrand the demo.
export const BRAND = {
  product: "TB-ERP",
  productBn: "টিবি-ইআরপি",
  tagline: "Rice Mill ERP · by TechBeez",
  company: "Karnaphuli Auto Rice Mills Ltd.",
  companyBn: "কর্ণফুলী অটো রাইস মিলস লিমিটেড",
  address: "BSCIC Industrial Area, Kalurghat, Chattogram",
  phone: "+880 1700-000000",
  bin: "000123456-0101",
  capacityTonsPerDay: 110,
};

/** Corporate income tax, non-listed company (Bangladesh, FY 2026-27). */
export const TAX_RATE = 0.275;
/** Bangladesh fiscal year runs July to June. */
export const FY_START = "2026-07-01";
export const FY_LABEL = "FY 2026-27";

export const KG_PER_MAUND = 40;

// Demo "today". Seed data runs up to this date.
export const DEMO_TODAY = "2026-11-29";
/** First day of transaction-level data; the general ledger goes live here with opening balances. */
export const DETAIL_DAYS = 60;
export const DETAIL_START = (() => {
  const d = new Date(DEMO_TODAY + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - (DETAIL_DAYS - 1));
  return d.toISOString().slice(0, 10);
})();
