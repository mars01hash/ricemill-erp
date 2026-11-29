// Master data & system configuration. Seeded here, persisted with the rest of the demo DB.
import { BRAND, FY_LABEL, FY_START, KG_PER_MAUND } from "./config";
import type { PayMethod, Role } from "./types";

export interface CompanyProfile {
  legalName: string;
  nameBn: string;
  shortName: string;
  entityType: string;
  rjscNo: string;
  incorporated: string;
  tradeLicence: string;
  bin: string;
  tin: string;
  ercNo: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  currency: string;
  timezone: string;
}

export interface Row {
  id: string;
  active: boolean;
  /** System rows can't be edited: other modules depend on them. */
  locked?: boolean;
}

export interface Company extends Row { code: string; name: string; kind: "parent" | "subsidiary" | "sister"; bin: string; tin: string; ownershipPct: number }
export interface Mill extends Row { code: string; name: string; companyId: string; district: string; type: "auto" | "semi-auto" | "husking"; capacityTpd: number }
export interface Branch extends Row { code: string; name: string; millId: string; kind: "head_office" | "factory" | "sales_depot" | "purchase_centre" | "warehouse"; location: string; inCharge: string }
export interface BusinessUnit extends Row { code: string; name: string; companyId: string }
export interface Department extends Row { code: string; name: string; unitId: string; head: string; costCentre: string }
export interface ProductionLine extends Row { code: string; name: string; millId: string; process: "parboiled" | "atap" | "both"; capacityTph: number; shifts: number; machineIds: string[] }
export interface Category extends Row { code: string; name: string; kind: "raw" | "finished" | "byproduct" | "packaging" | "consumable"; glAccount: string; valuation: "fifo" | "weighted" }
export interface PaddyVariety extends Row { code: string; name: string; nameBn: string; season: "Aman" | "Boro" | "Aus" | "All"; riceVarietyId: string; stdMoisture: number; maxMoisture: number; maxDust: number }
export interface RiceProduct extends Row { sku: string; varietyId: string; process: "parboiled" | "atap"; categoryId: string }
export interface Grade extends Row { code: string; name: string; maxBroken: number; maxChalky: number; minLengthMm: number; maxMoisture: number; priceAdj: number }
export interface Packaging extends Row { code: string; name: string; material: "jute" | "pp" | "laminated" | "loose"; sizeKg: number; tareG: number; unitCost: number; printed: boolean; stockItem: string }
export interface Uom extends Row { code: string; name: string; nameBn: string; kind: "weight" | "count" | "volume" | "energy" | "time"; base: boolean }
export interface Conversion extends Row { from: string; to: string; factor: number; scope: string }
export interface FiscalYear extends Row { label: string; start: string; end: string; status: "open" | "closed" | "future" }
export interface Period extends Row { month: string; status: "open" | "soft_closed" | "closed" }
export interface Tax extends Row { code: string; name: string; kind: "VAT" | "VDS" | "AIT" | "TDS" | "Deduction"; rate: number; appliesTo: string; ledger: string }
export interface PaymentMethodCfg extends Row { method: PayMethod; name: string; accountId: string; feePct: number; needsRef: boolean; maxAmount: number }
export interface MoneyAccount extends Row { code: string; name: string; kind: "cash" | "bank" | "cc" | "mfs"; bank: string; branch: string; accountNo: string; glCode: string; balanceKey: "cash" | "bank" | "bkash" | "nagad" | "" }
export interface PriceList extends Row { code: string; name: string; customerType: "dealer" | "distributor" | "aratdar" | "retail" | "institutional" | "corporate" | "government" | "byproduct"; adjPerKg: number; validFrom: string; validTo: string; creditDays: number; maxDiscount: number }
export interface ApprovalLevel extends Row { docType: string; level: number; upTo: number; approver: Role }
export interface Workflow extends Row { name: string; module: string; steps: { name: string; role: Role; required: boolean }[] }
export interface NumberSeries extends Row { docType: string; prefix: string; pattern: string; padding: number; next: number; resetYearly: boolean; template: string; copies: number }

export interface SetupState {
  company: CompanyProfile;
  companies: Company[];
  mills: Mill[];
  branches: Branch[];
  units: BusinessUnit[];
  departments: Department[];
  lines: ProductionLine[];
  categories: Category[];
  paddyVarieties: PaddyVariety[];
  riceProducts: RiceProduct[];
  grades: Grade[];
  packaging: Packaging[];
  uoms: Uom[];
  conversions: Conversion[];
  fiscalYears: FiscalYear[];
  periods: Period[];
  taxes: Tax[];
  payMethods: PaymentMethodCfg[];
  accounts: MoneyAccount[];
  priceLists: PriceList[];
  approvalLevels: ApprovalLevel[];
  workflows: Workflow[];
  numbering: NumberSeries[];
}
export type SetupList = { [K in keyof SetupState]: SetupState[K] extends unknown[] ? K : never }[keyof SetupState];

const on = <T extends object>(x: T) => ({ active: true, ...x });

export function buildSetup(varietyIds: string[], machineIds: string[]): SetupState {
  const fyYear = Number(FY_START.slice(0, 4));
  const periods: Period[] = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(fyYear, 6 + i, 1));
    const month = d.toISOString().slice(0, 7);
    return { id: month, month, active: true, status: month < "2026-10" ? "closed" : month === "2026-10" ? "soft_closed" : "open" };
  });
  const riceVar: Record<string, [string, string, PaddyVariety["season"]]> = {
    miniket: ["Miniket (Jirashail) paddy", "মিনিকেট ধান", "Boro"],
    nazirshail: ["Najirshail paddy", "নাজিরশাইল ধান", "Boro"],
    brri28: ["BRRI dhan28", "ব্রি ধান২৮", "Boro"],
    brri29: ["BRRI dhan29", "ব্রি ধান২৯", "Boro"],
    paijam: ["Paijam paddy", "পাইজাম ধান", "Aman"],
    brri49: ["BRRI dhan49", "ব্রি ধান৪৯", "Aman"],
    swarna: ["Swarna (Guti) paddy", "স্বর্ণা ধান", "Aman"],
    brri75: ["BRRI dhan75", "ব্রি ধান৭৫", "Aman"],
    br11: ["BR11 (Mukta)", "বিআর১১ ধান", "Aman"],
    kataribhog: ["Kataribhog paddy", "কাটারিভোগ ধান", "Aman"],
    chinigura: ["Chinigura paddy", "চিনিগুঁড়া ধান", "Aman"],
  };
  return {
    company: {
      legalName: BRAND.company,
      nameBn: BRAND.companyBn,
      shortName: "KARML",
      entityType: "Private Limited Company",
      rjscNo: "C-104578/2011",
      incorporated: "2011-03-14",
      tradeLicence: "TRAD/CCC/041255/2026",
      bin: BRAND.bin,
      tin: "385412709654",
      ercNo: "RA-0112458",
      address: BRAND.address,
      phone: BRAND.phone,
      email: "info@karnaphulirice.com.bd",
      website: "karnaphulirice.com.bd",
      currency: "BDT (৳)",
      timezone: "Asia/Dhaka (UTC+6)",
    },
    companies: [
      on({ id: "CO1", code: "KARML", name: BRAND.company, kind: "parent" as const, bin: BRAND.bin, tin: "385412709654", ownershipPct: 100 }),
      on({ id: "CO2", code: "KAGRO", name: "Karnaphuli Agro Products Ltd.", kind: "subsidiary" as const, bin: "000456789-0101", tin: "512047803311", ownershipPct: 80 }),
      on({ id: "CO3", code: "KLOG", name: "Karnaphuli Logistics", kind: "sister" as const, bin: "001122334-0101", tin: "620015478822", ownershipPct: 0 }),
    ],
    mills: [
      on({ id: "ML1", code: "KLG", name: "Kalurghat Auto Rice Mill", companyId: "CO1", district: "Chattogram", type: "auto" as const, capacityTpd: BRAND.capacityTonsPerDay }),
      on({ id: "ML2", code: "DNJ", name: "Dinajpur Semi-auto Mill", companyId: "CO2", district: "Dinajpur", type: "semi-auto" as const, capacityTpd: 45 }),
      { id: "ML3", code: "NAO", name: "Naogaon Husking Unit", companyId: "CO2", district: "Naogaon", type: "husking" as const, capacityTpd: 18, active: false },
    ],
    branches: [
      on({ id: "BR1", code: "HO", name: "Head Office, Agrabad", millId: "ML1", kind: "head_office" as const, location: "Agrabad C/A, Chattogram", inCharge: "Alhaj Nurul Absar" }),
      on({ id: "BR2", code: "KLG-F", name: "Kalurghat Factory", millId: "ML1", kind: "factory" as const, location: "BSCIC, Kalurghat", inCharge: "Engr. Kamrul Hasan" }),
      on({ id: "BR3", code: "PHT", name: "Pahartali Sales Depot", millId: "ML1", kind: "sales_depot" as const, location: "Pahartali, Chattogram", inCharge: "Rashed Chowdhury" }),
      on({ id: "BR4", code: "DNJ-P", name: "Dinajpur Purchase Centre", millId: "ML2", kind: "purchase_centre" as const, location: "Pulhat, Dinajpur", inCharge: "Md. Jahangir Alam" }),
      on({ id: "BR5", code: "NAO-W", name: "Naogaon Paddy Warehouse", millId: "ML2", kind: "warehouse" as const, location: "Naogaon Sadar", inCharge: "Abul Kalam" }),
    ],
    units: [
      on({ id: "BU1", code: "RICE", name: "Rice Milling", companyId: "CO1" }),
      on({ id: "BU2", code: "BYP", name: "By-products (bran, husk, khud)", companyId: "CO1" }),
      on({ id: "BU3", code: "CMIL", name: "Contract Milling", companyId: "CO1" }),
      on({ id: "BU4", code: "GOV", name: "Government Supply", companyId: "CO1" }),
      on({ id: "BU5", code: "TRD", name: "Paddy Trading", companyId: "CO2" }),
    ],
    departments: [
      ["PRD", "Production", "BU1", "Engr. Kamrul Hasan", "CC-100"],
      ["QC", "Quality Control", "BU1", "Nasrin Akter", "CC-110"],
      ["PUR", "Procurement", "BU1", "Md. Selim", "CC-120"],
      ["STR", "Stores & Godown", "BU1", "Monir Hossain", "CC-130"],
      ["SAL", "Sales & Marketing", "BU1", "Rashed Chowdhury", "CC-200"],
      ["ACC", "Accounts & Finance", "BU1", "Abu Taher, ACCA", "CC-300"],
      ["MNT", "Maintenance", "BU1", "Engr. Kamrul Hasan", "CC-140"],
      ["TRN", "Transport", "BU2", "Rashed Chowdhury", "CC-210"],
      ["ADM", "Admin & HR", "BU1", "Alhaj Nurul Absar", "CC-400"],
    ].map(([code, name, unitId, head, costCentre], i) => on({ id: `DP${i + 1}`, code, name, unitId, head, costCentre })),
    lines: [
      on({ id: "LN1", code: "PB-1", name: "Parboiling & Milling Line 1", millId: "ML1", process: "parboiled" as const, capacityTph: 3.5, shifts: 2, machineIds: machineIds.filter((m) => ["M01", "M02", "M03", "M04", "M05", "M07", "M09", "M10", "M12", "M13", "M14"].includes(m)) }),
      on({ id: "LN2", code: "AT-1", name: "Atap Milling Line 2", millId: "ML1", process: "atap" as const, capacityTph: 2, shifts: 2, machineIds: machineIds.filter((m) => ["M06", "M08", "M11"].includes(m)) }),
      on({ id: "LN3", code: "UT", name: "Utilities", millId: "ML1", process: "both" as const, capacityTph: 0, shifts: 3, machineIds: machineIds.filter((m) => m === "M15") }),
    ],
    categories: [
      on({ id: "CT1", code: "PDY", name: "Paddy (dhan)", kind: "raw" as const, glAccount: "1310 Raw material - Paddy", valuation: "fifo" as const }),
      on({ id: "CT2", code: "RSD", name: "Siddho (parboiled) rice", kind: "finished" as const, glAccount: "1320 Finished goods - Rice", valuation: "weighted" as const }),
      on({ id: "CT3", code: "RAT", name: "Atap (non-parboiled) rice", kind: "finished" as const, glAccount: "1320 Finished goods - Rice", valuation: "weighted" as const }),
      on({ id: "CT4", code: "RAR", name: "Aromatic / fine rice", kind: "finished" as const, glAccount: "1320 Finished goods - Rice", valuation: "weighted" as const }),
      on({ id: "CT5", code: "BYP", name: "By-products (khud, kura, tush)", kind: "byproduct" as const, glAccount: "1330 By-products", valuation: "weighted" as const }),
      on({ id: "CT6", code: "PKG", name: "Bags & packaging", kind: "packaging" as const, glAccount: "1340 Packaging material", valuation: "weighted" as const }),
      on({ id: "CT7", code: "SPR", name: "Spares & consumables", kind: "consumable" as const, glAccount: "1350 Stores & spares", valuation: "weighted" as const }),
    ],
    paddyVarieties: varietyIds.map((v, i) => {
      const [name, nameBn, season] = riceVar[v] ?? [v, v, "All" as const];
      return on({ id: `PV${String(i + 1).padStart(2, "0")}`, code: `P-${v.toUpperCase().slice(0, 6)}`, name, nameBn, season, riceVarietyId: v, stdMoisture: 14, maxMoisture: 18, maxDust: 2 });
    }),
    riceProducts: varietyIds.flatMap((v) =>
      (["parboiled", "atap"] as const).map((p) =>
        ({
          id: `${v}:${p}`,
          sku: `${p === "parboiled" ? "SD" : "AT"}-${v.toUpperCase().slice(0, 6)}`,
          varietyId: v,
          process: p,
          categoryId: ["kataribhog", "chinigura"].includes(v) ? "CT4" : p === "parboiled" ? "CT2" : "CT3",
          // Aromatic rice is sold atap only; coarse BR-11 is sold siddho only.
          active: !(["kataribhog", "chinigura"].includes(v) && p === "parboiled") && !(v === "br11" && p === "atap"),
        }) satisfies RiceProduct,
      ),
    ),
    grades: [
      on({ id: "GR1", code: "A+", name: "Premium (Sortex, export quality)", maxBroken: 3, maxChalky: 2, minLengthMm: 6.0, maxMoisture: 13, priceAdj: 2 }),
      on({ id: "GR2", code: "A", name: "Grade A (standard)", maxBroken: 5, maxChalky: 4, minLengthMm: 5.5, maxMoisture: 14, priceAdj: 0 }),
      on({ id: "GR3", code: "B", name: "Grade B (commercial)", maxBroken: 10, maxChalky: 8, minLengthMm: 5.0, maxMoisture: 14, priceAdj: -2 }),
      on({ id: "GR4", code: "GOV", name: "Govt. procurement spec", maxBroken: 25, maxChalky: 6, minLengthMm: 0, maxMoisture: 14, priceAdj: 0 }),
      on({ id: "GR5", code: "R", name: "Reject / re-process", maxBroken: 100, maxChalky: 100, minLengthMm: 0, maxMoisture: 100, priceAdj: -6 }),
    ],
    packaging: [
      on({ id: "PK1", code: "J50", name: "Jute bag 50 kg", material: "jute" as const, sizeKg: 50, tareG: 650, unitCost: 75, printed: false, stockItem: "bag:jute50" }),
      on({ id: "PK2", code: "J25", name: "Jute bag 25 kg", material: "jute" as const, sizeKg: 25, tareG: 380, unitCost: 48, printed: false, stockItem: "bag:jute25" }),
      on({ id: "PK3", code: "P10", name: "Branded PP bag 10 kg", material: "pp" as const, sizeKg: 10, tareG: 90, unitCost: 22, printed: true, stockItem: "bag:pp10" }),
      on({ id: "PK4", code: "P5", name: "Branded PP bag 5 kg", material: "pp" as const, sizeKg: 5, tareG: 55, unitCost: 15, printed: true, stockItem: "bag:pp5" }),
      on({ id: "PK5", code: "L2", name: "Laminated pouch 2 kg (aromatic)", material: "laminated" as const, sizeKg: 2, tareG: 30, unitCost: 18, printed: true, stockItem: "bag:lam2" }),
      on({ id: "PK7", code: "L1", name: "Laminated pouch 1 kg (aromatic)", material: "laminated" as const, sizeKg: 1, tareG: 18, unitCost: 11, printed: true, stockItem: "bag:lam1" }),
      on({ id: "PK6", code: "BLK", name: "Bulk / loose (truck)", material: "loose" as const, sizeKg: 0, tareG: 0, unitCost: 0, printed: false, stockItem: "" }),
    ],
    uoms: [
      { id: "kg", code: "KG", name: "Kilogram", nameBn: "কেজি", kind: "weight" as const, base: true, active: true, locked: true },
      { id: "mt", code: "MT", name: "Metric ton", nameBn: "মেট্রিক টন", kind: "weight" as const, base: false, active: true, locked: true },
      { id: "md", code: "MD", name: "Maund", nameBn: "মণ", kind: "weight" as const, base: false, active: true, locked: true },
      on({ id: "bag", code: "BAG", name: "Bag", nameBn: "বস্তা", kind: "count" as const, base: false }),
      on({ id: "q", code: "QTL", name: "Quintal", nameBn: "কুইন্টাল", kind: "weight" as const, base: false }),
      on({ id: "seer", code: "SR", name: "Seer", nameBn: "সের", kind: "weight" as const, base: false }),
      on({ id: "pcs", code: "PCS", name: "Pieces", nameBn: "পিস", kind: "count" as const, base: true }),
      on({ id: "l", code: "L", name: "Litre", nameBn: "লিটার", kind: "volume" as const, base: true }),
      on({ id: "kwh", code: "KWH", name: "Kilowatt-hour", nameBn: "কিলোওয়াট-ঘণ্টা", kind: "energy" as const, base: true }),
    ],
    conversions: [
      { id: "C1", from: "MT", to: "KG", factor: 1000, scope: "Global", active: true, locked: true },
      { id: "C2", from: "MD", to: "KG", factor: KG_PER_MAUND, scope: "Global (standard maund)", active: true, locked: true },
      on({ id: "C3", from: "QTL", to: "KG", factor: 100, scope: "Global" }),
      on({ id: "C4", from: "SR", to: "KG", factor: 0.933, scope: "Global" }),
      on({ id: "C5", from: "BAG", to: "KG", factor: 50, scope: "Jute bag 50 kg" }),
      on({ id: "C6", from: "BAG", to: "KG", factor: 25, scope: "Jute bag 25 kg" }),
      on({ id: "C7", from: "BAG", to: "KG", factor: 10, scope: "Branded PP bag 10 kg" }),
      on({ id: "C8", from: "BAG", to: "KG", factor: 5, scope: "Branded PP bag 5 kg" }),
      on({ id: "C9", from: "BAG", to: "KG", factor: 75, scope: "Paddy sack (purchase)" }),
    ],
    fiscalYears: [
      { id: "FY25", label: "FY 2025-26", start: "2025-07-01", end: "2026-06-30", status: "closed", active: true },
      { id: "FY26", label: FY_LABEL, start: FY_START, end: `${fyYear + 1}-06-30`, status: "open", active: true },
      { id: "FY27", label: "FY 2027-28", start: "2027-07-01", end: "2028-06-30", status: "future", active: true },
    ],
    periods,
    taxes: [
      on({ id: "TX1", code: "VAT-EX", name: "VAT on rice & paddy (exempt)", kind: "VAT" as const, rate: 0, appliesTo: "Rice, paddy, broken rice sales", ledger: "2210 VAT payable" }),
      on({ id: "TX2", code: "VAT-15", name: "VAT standard rate", kind: "VAT" as const, rate: 15, appliesTo: "Taxable supplies (none at present: rice and by-products are invoiced exempt; confirm with VAT consultant)", ledger: "2210 VAT payable" }),
      on({ id: "TX3", code: "VDS", name: "VAT deducted at source", kind: "VDS" as const, rate: 7.5, appliesTo: "Supplier bills for taxable services", ledger: "2220 VDS payable" }),
      on({ id: "TX4", code: "AIT-SUP", name: "AIT on supply of goods", kind: "AIT" as const, rate: 2, appliesTo: "Govt. supply bills (deducted by buyer)", ledger: "1450 AIT receivable" }),
      on({ id: "TX5", code: "TDS-SAL", name: "Tax deducted from salary", kind: "TDS" as const, rate: 5, appliesTo: "Salaries above the tax-free threshold", ledger: "2230 TDS payable" }),
      on({ id: "TX6", code: "MST", name: "Moisture deduction (paddy)", kind: "Deduction" as const, rate: 14, appliesTo: "Paddy purchase, % moisture basis", ledger: "Weight deduction" }),
      on({ id: "TX7", code: "DST", name: "Dust / foreign matter allowance", kind: "Deduction" as const, rate: 1, appliesTo: "Paddy purchase, % tolerance", ledger: "Weight deduction" }),
    ],
    payMethods: [
      { id: "PM1", method: "cash", name: "Cash", accountId: "AC1", feePct: 0, needsRef: false, maxAmount: 50_000, active: true, locked: false },
      { id: "PM2", method: "bank", name: "Bank transfer (BEFTN / RTGS)", accountId: "AC2", feePct: 0, needsRef: true, maxAmount: 0, active: true },
      { id: "PM3", method: "cheque", name: "Cheque", accountId: "AC2", feePct: 0, needsRef: true, maxAmount: 0, active: true },
      { id: "PM4", method: "bkash", name: "bKash merchant", accountId: "AC5", feePct: 1.5, needsRef: true, maxAmount: 300_000, active: true },
      { id: "PM5", method: "nagad", name: "Nagad merchant", accountId: "AC6", feePct: 1.2, needsRef: true, maxAmount: 300_000, active: true },
    ],
    accounts: [
      on({ id: "AC1", code: "1110", name: "Cash in hand (factory)", kind: "cash" as const, bank: "", branch: "Kalurghat", accountNo: "", glCode: "1110", balanceKey: "cash" as const }),
      on({ id: "AC2", code: "1120", name: "Islami Bank current a/c", kind: "bank" as const, bank: "Islami Bank Bangladesh PLC", branch: "Agrabad", accountNo: "2050 1230 1004 5521", glCode: "1120", balanceKey: "bank" as const }),
      on({ id: "AC3", code: "1121", name: "Sonali Bank SND a/c (govt. bills)", kind: "bank" as const, bank: "Sonali Bank PLC", branch: "Laldighi", accountNo: "0112 3400 4471", glCode: "1121", balanceKey: "" as const }),
      on({ id: "AC4", code: "2110", name: "CC (Hypo) loan a/c", kind: "cc" as const, bank: "Islami Bank Bangladesh PLC", branch: "Agrabad", accountNo: "CC-2050-7781", glCode: "2110", balanceKey: "" as const }),
      on({ id: "AC5", code: "1130", name: "bKash merchant wallet", kind: "mfs" as const, bank: "bKash", branch: "", accountNo: "01711-000000", glCode: "1130", balanceKey: "bkash" as const }),
      on({ id: "AC6", code: "1131", name: "Nagad merchant wallet", kind: "mfs" as const, bank: "Nagad", branch: "", accountNo: "01811-000000", glCode: "1131", balanceKey: "nagad" as const }),
    ],
    priceLists: [
      on({ id: "PL1", code: "DLR", name: "Dealer list", customerType: "dealer" as const, adjPerKg: 0, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 15, maxDiscount: 1 }),
      on({ id: "PL2", code: "ARD", name: "Aratdar (wholesale)", customerType: "aratdar" as const, adjPerKg: -0.5, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 21, maxDiscount: 1 }),
      on({ id: "PL3", code: "RTL", name: "Retail / counter", customerType: "retail" as const, adjPerKg: 2, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 0, maxDiscount: 0.5 }),
      on({ id: "PL4", code: "GOV", name: "Govt. contract rate", customerType: "government" as const, adjPerKg: -3, validFrom: "2026-11-01", validTo: "2027-02-28", creditDays: 45, maxDiscount: 0 }),
      on({ id: "PL5", code: "DST", name: "Distributor list", customerType: "distributor" as const, adjPerKg: -1, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 21, maxDiscount: 1 }),
      on({ id: "PL6", code: "INS", name: "Institutional (hospitals, hostels)", customerType: "institutional" as const, adjPerKg: 0.5, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 30, maxDiscount: 0.5 }),
      on({ id: "PL7", code: "CRP", name: "Corporate & super shops", customerType: "corporate" as const, adjPerKg: 1.5, validFrom: "2026-11-01", validTo: "2026-12-31", creditDays: 30, maxDiscount: 1 }),
    ],
    approvalLevels: [
      ["Sales order (credit)", 1, 200_000, "manager"],
      ["Sales order (credit)", 2, 0, "owner"],
      ["Paddy purchase", 1, 500_000, "manager"],
      ["Paddy purchase", 2, 0, "owner"],
      ["Dadon (advance)", 1, 0, "owner"],
      ["Payment voucher", 1, 50_000, "accountant"],
      ["Payment voucher", 2, 300_000, "manager"],
      ["Payment voucher", 3, 0, "owner"],
      ["Spare requisition", 1, 100_000, "manager"],
      ["Spare requisition", 2, 0, "owner"],
      ["Stock adjustment", 1, 0, "manager"],
    ].map(([docType, level, upTo, approver], i) => on({ id: `AL${i + 1}`, docType: docType as string, level: level as number, upTo: upTo as number, approver: approver as Role })),
    workflows: [
      on({ id: "WF1", name: "Paddy purchase", module: "Procurement", steps: [
        { name: "Gate entry & weighing", role: "gate" as Role, required: true },
        { name: "QC sampling (moisture, dust)", role: "qc" as Role, required: true },
        { name: "Rate & acceptance", role: "manager" as Role, required: true },
        { name: "Unload to godown", role: "godown" as Role, required: true },
        { name: "Supplier payment", role: "accountant" as Role, required: true },
      ] }),
      on({ id: "WF2", name: "Production batch", module: "Production", steps: [
        { name: "Batch plan", role: "manager" as Role, required: true },
        { name: "Paddy issue from godown", role: "godown" as Role, required: true },
        { name: "In-process QC", role: "qc" as Role, required: false },
        { name: "Output & yield recording", role: "manager" as Role, required: true },
        { name: "Finished goods QC & grading", role: "qc" as Role, required: true },
      ] }),
      on({ id: "WF3", name: "Sales order to cash", module: "Sales", steps: [
        { name: "Order entry", role: "sales" as Role, required: true },
        { name: "Credit check / approval", role: "owner" as Role, required: true },
        { name: "Delivery challan & loading", role: "godown" as Role, required: true },
        { name: "Invoice (Mushak 6.3)", role: "accountant" as Role, required: true },
        { name: "Collection", role: "sales" as Role, required: true },
      ] }),
      on({ id: "WF4", name: "Expense & payment", module: "Accounts", steps: [
        { name: "Requisition", role: "manager" as Role, required: true },
        { name: "Approval as per hierarchy", role: "owner" as Role, required: true },
        { name: "Payment voucher", role: "accountant" as Role, required: true },
      ] }),
    ],
    numbering: [
      ["Weighbridge slip", "WB", "{P}-{SEQ}", 4, 1201, false, "Thermal 80mm", 2],
      ["Paddy purchase bill", "PB", "{P}/{FY}/{SEQ}", 5, 3415, true, "A5 portrait", 2],
      ["Production batch", "BT", "{P}-{YYMM}-{SEQ}", 3, 87, true, "A4 portrait", 1],
      ["Sales order", "SO", "{P}-{SEQ}", 4, 1340, false, "A4 portrait", 1],
      ["Delivery challan", "CH", "{P}-{SEQ}", 4, 1288, false, "A5 portrait", 3],
      ["Sales invoice (Mushak 6.3)", "INV", "{P}/{FY}/{SEQ}", 5, 1265, true, "A4 Mushak 6.3", 3],
      ["Money receipt", "MR", "{P}/{FY}/{SEQ}", 5, 2210, true, "A5 landscape", 2],
      ["Payment voucher", "PV", "{P}/{FY}/{SEQ}", 5, 980, true, "A5 landscape", 1],
      ["Journal voucher", "JV", "{P}/{FY}/{SEQ}", 5, 214, true, "A4 portrait", 1],
      ["Gate pass", "GP", "{P}-{YYMM}-{SEQ}", 4, 512, true, "Thermal 80mm", 2],
    ].map(([docType, prefix, pattern, padding, next, resetYearly, template, copies], i) =>
      on({ id: `NS${i + 1}`, docType: docType as string, prefix: prefix as string, pattern: pattern as string, padding: padding as number, next: next as number, resetYearly: resetYearly as boolean, template: template as string, copies: copies as number }),
    ),
  };
}

/** Renders the next document number for a series. */
export function previewNumber(s: Pick<NumberSeries, "prefix" | "pattern" | "padding" | "next">, today: string, fyLabel: string): string {
  const fy = fyLabel.replace(/^FY\s*/, "").replace("-", "");
  return s.pattern
    .replace("{P}", s.prefix)
    .replace("{FY}", fy)
    .replace("{YYMM}", today.slice(2, 4) + today.slice(5, 7))
    .replace("{SEQ}", String(s.next).padStart(s.padding, "0"));
}
