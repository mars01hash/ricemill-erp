export type Role =
  | "owner"
  | "manager"
  | "gate"
  | "qc"
  | "accountant"
  | "sales"
  | "godown"
  | "security";

export type Process = "parboiled" | "atap";

export interface Variety {
  id: string;
  name: string;
  nameBn: string;
  paddyRate: number; // BDT per maund (40 kg)
  riceRate: number; // BDT per kg wholesale
  yieldRice: number; // expected head rice fraction of paddy
  aromatic?: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  type: "farmer" | "bepari" | "faria";
  district: string;
  phone: string;
  advance: number; // dadon outstanding (mill gave to supplier)
  payable: number; // mill owes supplier
  profile?: SupplierProfile;
}

export interface SupplierProfile {
  nid?: string;
  photo?: string; // data URL
  fatherName?: string;
  village?: string;
  union?: string;
  upazila?: string;
  mouza?: string;
  tradeLicence?: string;
  mfsNo?: string; // bKash / Nagad wallet for payment
  bankAccount?: string;
  landOwnAcres?: number;
  landLeasedAcres?: number;
  irrigation?: "deep tubewell" | "shallow tubewell" | "canal" | "rain-fed";
  crops?: string[]; // variety ids grown
  history?: { season: string; acres: number; varietyId: string; yieldMaund: number; soldToUsMaund: number }[];
  creditLimit?: number; // max dadon exposure
  verified?: boolean;
  blocked?: boolean;
  registeredOn?: string;
  notes?: string;
}

export interface Customer {
  id: string;
  name: string;
  type: "dealer" | "distributor" | "aratdar" | "retail" | "institutional" | "corporate" | "government" | "byproduct";
  district: string;
  phone: string;
  creditLimit: number;
  receivable: number;
  zoneId?: string;
  priceListId?: string; // pricing category
  salesRep?: string;
  contactPerson?: string;
  tradeLicence?: string;
  paymentDays?: number;
  registeredOn?: string;
}

export interface SalesRep {
  id: string;
  name: string;
  phone: string;
  zoneId: string;
  commissionPct: number; // on collected rice sales
}

export interface Zone {
  id: string;
  name: string;
  districts: string[];
  manager: string;
  priceAdjPerKg: number; // regional price difference (freight)
}

export interface SalesInquiry {
  id: string;
  date: string;
  customerId?: string;
  prospect?: string;
  phone: string;
  item: string;
  kg: number;
  needBy: string;
  channel: "phone" | "visit" | "whatsapp" | "tender";
  status: "open" | "quoted" | "lost";
  note: string;
  quotationId?: string;
}

export interface Quotation {
  id: string;
  date: string;
  validTo: string;
  customerId: string;
  lines: OrderLine[];
  total: number;
  status: "sent" | "accepted" | "expired" | "lost";
  inquiryId?: string;
  orderId?: string;
  terms: string;
}

export interface SalesContract {
  id: string;
  date: string;
  customerId: string;
  item: string;
  kg: number;
  rate: number;
  bagSize: OrderLine["bagSize"];
  from: string;
  to: string;
  status: "active" | "completed" | "cancelled";
  note: string;
}

export interface SalesReturn {
  id: string;
  date: string;
  orderId: string;
  customerId: string;
  item: string;
  kg: number;
  rate: number;
  amount: number;
  reason: string;
  condition: "resaleable" | "damaged";
  kind: "return" | "exchange";
  exchangeOrderId?: string;
}

export interface DealerAgreement {
  id: string;
  customerId: string;
  from: string;
  to: string;
  territory: string; // district
  exclusive: boolean;
  monthlyTargetKg: number;
  commissionPct: number; // on collected sales
  slabs: { pct: number; bonusPerKg: number }[]; // incentive once target achievement reaches pct
  deposit: number;
  status: "active" | "expired";
}

export interface Allocation {
  id: string;
  month: string; // YYYY-MM
  customerId: string;
  item: string;
  kg: number;
}

export interface DistReport {
  id: string;
  weekStart: string;
  customerId: string;
  item: string;
  openingKg: number;
  receivedKg: number;
  soldKg: number;
  closingKg: number;
  retailers: number;
}

export interface DealerSettlement {
  id: string;
  date: string;
  customerId: string;
  period: string; // YYYY-MM
  commission: number;
  incentive: number;
  returnsCredit: number;
  total: number;
}

export interface BpTest {
  id: string;
  date: string;
  item: string;
  batchId?: string;
  moisture: number;
  oilPct?: number; // bran
  ffaPct?: number; // bran free fatty acid
  ashPct?: number; // husk
  sizeGrade?: "big" | "medium" | "small"; // broken rice
  grade: "A" | "B" | "C";
  by: string;
}

export interface BpPrice {
  item: string;
  grade: "A" | "B" | "C";
  rate: number;
}

export interface WasteLog {
  id: string;
  date: string;
  kind: "stones & sand" | "chaff & straw" | "floor sweepings" | "boiler ash" | "spoiled grain";
  source: string;
  kg: number;
  method: "landfill" | "sold" | "brick kiln" | "compost" | "burnt in boiler";
  party: string;
  cost: number;
  revenue: number;
  docNo: string;
}

export interface FgLot {
  id: string; // printed batch number
  item: string;
  grade: string;
  batchId?: string;
  packSize: OrderLine["bagSize"];
  bagsIn: number;
  bagsLeft: number;
  mfgDate: string;
  bestBefore: string;
  godownId: string;
  brand: string;
  status: "quarantine" | "released" | "rejected";
  packRunId?: string;
  source: "production" | "repack" | "return" | "opening";
  inspection?: { by: Role; at: string; moisture?: number; broken?: number; sealOk: boolean; labelOk: boolean; note?: string };
  release?: { by: Role; at: string };
}

export interface PackRun {
  id: string;
  date: string;
  shift: "A" | "B";
  batchId?: string;
  item: string;
  packSize: OrderLine["bagSize"];
  machine: string;
  operator: string;
  targetBags: number;
  packedBags: number;
  rejectBags: number;
  weigh: { n: number; meanG: number; sdG: number; minG: number; maxG: number; under: number; over: number };
  sealOk: boolean;
  printOk: boolean;
  lotId: string;
  bagItem: string;
  brand: string;
}

export interface LabelTemplate {
  id: string;
  brand: string;
  name: string;
  lang: "en" | "bn" | "both";
  packSizes: number[];
  showMrp: boolean;
  color: string;
}

export interface Repack {
  id: string;
  date: string;
  fromLotId: string;
  fromBags: number;
  toPackSize: OrderLine["bagSize"];
  toBags: number;
  lossKg: number;
  reason: string;
  newLotId: string;
}

export interface Broker {
  id: string;
  name: string;
  phone: string;
  ratePerMaund: number;
  area?: string;
  nid?: string;
  active?: boolean;
  /** Commission already paid, all time (demo window). */
  commissionPaid?: number;
}

export interface Godown {
  id: string;
  name: string;
  kind: "paddy" | "rice" | "byproduct" | "bags";
  capacityKg: number;
}

export type ReceiptStatus = "weighed" | "qc_done" | "accepted" | "paid";

export interface PaddyReceipt {
  id: string;
  date: string; // ISO date
  time: string;
  supplierId: string;
  varietyId: string;
  brokerId?: string;
  truckNo: string;
  driver: string;
  grossKg: number;
  tareKg: number;
  netKg: number;
  moisture: number; // %
  dust: number; // % foreign matter
  deductionKg: number;
  acceptedKg: number;
  ratePerMaund: number;
  amount: number;
  advanceDeducted: number;
  godownId: string;
  status: ReceiptStatus;
  shift: "A" | "B";
  poId?: string;
  broken?: number; // % broken / unusable grain in sample
  immature?: number; // % immature / chita grain
  sampleNo?: string;
  qualityAdj?: number; // BDT per maund taken off for quality
  grnNo?: string;
  /** Waiting for owner/manager approval before acceptance. */
  pendingAccept?: { rate: number; godownId: string; deduct: boolean; approvalId: string };
}

export interface ReceiptCancellation {
  id: string;
  date: string;
  kind: "cancelled" | "rejected";
  reason: string;
  receipt: PaddyReceipt;
  by: Role;
}

export interface PurchaseReturn {
  id: string;
  date: string;
  receiptId: string;
  supplierId: string;
  varietyId: string;
  kg: number;
  rate: number;
  amount: number;
  reason: string;
}

export interface PurchaseRequisition {
  id: string;
  date: string;
  varietyId: string;
  maund: number;
  neededBy: string;
  reason: string;
  requestedBy: Role;
  status: "pending" | "approved" | "rejected" | "ordered";
  poId?: string;
}

export interface PurchaseOrder {
  id: string;
  date: string;
  supplierId: string;
  brokerId?: string;
  varietyId: string;
  maund: number;
  ratePerMaund: number;
  maxMoisture: number;
  deliverBy: string;
  requisitionId?: string;
  status: "open" | "closed" | "cancelled";
  terms: string;
}

export interface SupplierAgreement {
  id: string;
  supplierId: string;
  from: string;
  to: string;
  varietyIds: string[];
  commitMaund: number;
  pricing: "fixed" | "market";
  rate: number; // fixed rate per maund, or premium over market rate
  paymentDays: number;
  status: "active" | "expired" | "draft";
}

export interface MarketPrice {
  id: string;
  date: string;
  market: string;
  varietyId: string;
  rate: number; // BDT per maund
}

export interface Negotiation {
  id: string;
  date: string;
  supplierId: string;
  varietyId: string;
  maund: number;
  asked: number;
  offered: number;
  agreed?: number;
  outcome: "agreed" | "pending" | "walked_away";
  note: string;
  by: Role;
}

export interface ProcTarget {
  id: string;
  season: string;
  varietyId: string;
  from: string;
  to: string;
  targetMaund: number;
  maxRate: number;
}

export interface Lot {
  id: string;
  receiptId: string;
  date: string;
  varietyId: string;
  godownId: string;
  kgIn: number;
  kgLeft: number;
  costPerKg: number;
  locationId?: string; // silo / bin / bay inside the godown
  moistureIn?: number; // moisture when received (accepted weight is on the 14% basis)
  moistureNow?: number; // latest reading in storage
  damagedKg?: number;
}

export interface StorageLocation {
  id: string;
  godownId: string;
  kind: "silo" | "bin" | "bay" | "stack";
  code: string;
  capacityKg: number;
  forItem: "paddy" | "rice" | "any";
  note?: string;
}

export interface Reservation {
  id: string;
  date: string;
  lotId?: string; // paddy reservations are lot-wise
  item: string;
  godownId: string;
  kg: number;
  purpose: "production" | "sales";
  ref: string; // production plan or sales order
  status: "active" | "consumed" | "released";
  by: Role;
}

export interface PestCheck {
  id: string;
  date: string;
  godownId: string;
  locationId?: string;
  inspector: string;
  finding: "none" | "weevil" | "moth" | "rodent" | "mould" | "birds";
  severity: 0 | 1 | 2 | 3; // 0 clean … 3 heavy
  moisture: number;
  tempC: number;
  action: "none" | "fumigation" | "rodent bait" | "aeration" | "isolate & dry" | "cleaning";
  chemical?: string;
  nextDue: string;
  note?: string;
}

export interface StockAdjustment {
  id: string;
  date: string;
  godownId: string;
  item: string;
  lotId?: string;
  kg: number; // + gain, − loss
  reason: "count variance" | "moisture loss" | "storage loss" | "pest damage" | "spillage" | "damaged to feed" | "other";
  note: string;
  value: number;
  status: "pending" | "approved" | "rejected";
  approvalId?: string;
  requestedBy: Role;
  countId?: string;
}

export interface StockLevel {
  item: string;
  minKg: number;
  maxKg: number;
}

export type BatchStatus = "planned" | "in_progress" | "completed";
export const BATCH_STAGES = [
  "soaking",
  "steaming",
  "drying",
  "husking",
  "polishing",
  "sorting",
  "grading",
] as const;
export type BatchStage = (typeof BATCH_STAGES)[number];

export interface Batch {
  id: string;
  date: string;
  varietyId: string;
  process: Process;
  lots: { lotId: string; kg: number }[];
  paddyKg: number;
  paddyCost: number;
  stage: BatchStage;
  status: BatchStatus;
  shift: "A" | "B";
  supervisor: string;
  out?: { rice: number; broken: number; bran: number; husk: number; loss: number };
  kwh?: number;
  huskFuelKg?: number;
  dieselL?: number;
  labourCost?: number;
  completedAt?: string;
  flagged?: string; // leakage / low yield note
  parboil?: ParboilRecord;
  approvedBy?: { role: Role; at: string; note?: string }; // batch completion sign-off
}

export type ParboilStage = "soak" | "steam" | "dry";

export interface ProcessReading {
  at: string; // "YYYY-MM-DD HH:MM"
  tempC?: number;
  pressureBar?: number;
  moisture?: number;
  note?: string;
  by: Role;
}

export interface ProcessUnit {
  id: string;
  kind: "tank" | "boiler" | "dryer" | "chatal";
  name: string;
  capacityKg: number; // per load (tank / dryer / yard); boiler: steam kg per hour
  machineId?: string; // link to the maintenance register
}

export interface ParboilRecord {
  soak?: {
    tankIds: string[];
    paddyKg: number;
    waterL: number;
    fillStart: string;
    fillEnd: string;
    start: string;
    end?: string;
    targetHrs: number;
    wetKg?: number; // drained weight after soaking
    readings: ProcessReading[];
    operator: string;
  };
  steam?: {
    boilerId: string;
    start: string;
    end?: string;
    targetMin: number;
    fuelHuskKg?: number;
    kwh?: number;
    readings: ProcessReading[];
    operator: string;
  };
  dry?: {
    dryerIds: string[];
    start: string;
    end?: string;
    initialMoisture: number;
    targetMoisture: number;
    inletTempC: number;
    finalMoisture?: number;
    wetKg: number;
    dryKg?: number;
    fuelHuskKg?: number;
    kwh?: number;
    passes: number; // 1 = first pass; more = re-dried
    readings: ProcessReading[];
    operator: string;
  };
  approvals: { stage: ParboilStage; by: Role; at: string; note?: string }[];
  deviations: { at: string; stage: ParboilStage; level: "warn" | "danger"; text: string }[];
}

// Item keys: rice:<varietyId>:<process> | broken | bran | husk | paddy:<varietyId> | bag:jute50 | bag:jute25 | bag:pp5 | bag:pp10
export interface StockMove {
  id: string;
  date: string;
  item: string;
  godownId: string;
  kg: number; // + in, - out
  ref: string;
  note: string;
}

export type OrderStatus =
  | "pending_approval"
  | "confirmed"
  | "delivered"
  | "invoiced"
  | "cancelled";

export interface OrderLine {
  item: string;
  kg: number;
  rate: number; // per kg
  bagSize: 50 | 25 | 10 | 5 | 2 | 1;
  listRate?: number; // price before discount
  grade?: string;
}

export interface SalesOrder {
  id: string;
  date: string;
  customerId: string;
  lines: OrderLine[];
  subtotal: number;
  vat: number;
  total: number;
  status: OrderStatus;
  challanNo?: string;
  invoiceNo?: string;
  truckId?: string;
  paid: number;
  createdBy: Role;
  govContractId?: string;
  saleType?: "credit" | "cash" | "bulk" | "spot" | "contract";
  quotationId?: string;
  contractId?: string;
  dealerPoNo?: string;
  salesRep?: string;
  cancelReason?: string;
  exchangeOf?: string;
}

export type PayMethod = "cash" | "bank" | "bkash" | "nagad" | "cheque";

export interface Payment {
  id: string;
  date: string;
  direction: "in" | "out";
  partyKind: "customer" | "supplier" | "broker" | "employee" | "other";
  partyId: string;
  amount: number;
  method: PayMethod;
  ref: string;
  note: string;
}

export interface Expense {
  id: string;
  date: string;
  head:
    | "electricity"
    | "diesel"
    | "salary"
    | "wages"
    | "maintenance"
    | "transport"
    | "bags"
    | "interest"
    | "office"
    | "licence";
  amount: number;
  method: PayMethod;
  note: string;
}

export interface Cheque {
  id: string;
  kind: "received" | "issued";
  partyName: string;
  bank: string;
  chequeNo: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: "pending" | "deposited" | "cleared" | "bounced";
}

export interface Approval {
  id: string;
  date: string;
  kind: "credit_limit" | "discount" | "purchase" | "payment" | "weight_override" | "stock_adjustment" | "qc_inspection" | "journal" | "budget";
  refId: string;
  title: string;
  detail: string;
  amount: number;
  requestedBy: Role;
  status: "pending" | "approved" | "rejected";
  decidedAt?: string;
}

export interface SmsLog {
  id: string;
  at: string;
  to: string;
  phone: string;
  text: string;
}

export interface AuditLog {
  id: string;
  at: string;
  role: Role;
  action: string;
  ref: string;
}

export interface DailyStat {
  date: string;
  paddyInKg: number;
  paddyCost: number;
  paddyMilledKg: number;
  riceOutKg: number;
  salesKg: number;
  salesValue: number;
  byproductSales: number;
  collections: number;
  processingCost: number;
  yieldPct: number;
}

export interface QcTest {
  id: string;
  date: string;
  refKind: "receipt" | "batch";
  refId: string;
  moisture: number;
  broken: number;
  chalky: number;
  grainLengthMm: number;
  foreign: number;
  result: "pass" | "fail" | "hold";
  officer: string;
  sampleId?: string;
  immature?: number; // % immature / chita grain (paddy)
  damaged?: number; // % damaged / insect-bored grain
  discolored?: number; // % discoloured / yellow grain
  breadthMm?: number;
  varietyFound?: string; // variety identified in the lab
  purity?: number; // % of sample true to the declared variety
  grade?: string; // grade code from the grading standard
  equipmentIds?: string[];
  approval?: { status: "pending" | "approved" | "rejected"; by?: Role; at?: string; note?: string };
  certNo?: string;
}

export interface LabSample {
  id: string;
  date: string;
  time: string;
  refKind: "receipt" | "batch" | "lot";
  refId: string;
  source: string; // where it was drawn, e.g. "Truck: top, middle, bottom (3 probes)"
  qtyG: number;
  sealNo: string;
  collectedBy: string;
  status: "registered" | "testing" | "tested" | "retained" | "disposed";
  testId?: string;
  retainUntil?: string;
}

export interface Calibration {
  date: string;
  by: string;
  agency: string; // in-house or external lab (e.g. BSTI)
  result: "pass" | "adjusted" | "fail";
  certNo?: string;
  note?: string;
}

export interface LabEquipment {
  id: string;
  name: string;
  kind: "moisture meter" | "balance" | "grain gauge" | "whiteness meter" | "sieve set" | "oven" | "husker (lab)";
  make: string;
  serial: string;
  intervalDays: number;
  calibrations: Calibration[];
  status: "in use" | "out for calibration" | "faulty";
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  dept: string;
  kind: "permanent" | "daily" | "piece";
  rate: number; // monthly salary, daily wage, or per-maund piece rate
  advance: number;
  phone: string;
  presentDays: number; // this month
}

export interface Machine {
  id: string;
  name: string;
  section: string;
  make: string;
  lastService: string;
  nextService: string;
  runHours: number;
  status: "running" | "idle" | "breakdown" | "service";
  kw: number;
}

export interface MaintenanceLog {
  id: string;
  date: string;
  machineId: string;
  kind: "breakdown" | "preventive";
  downtimeHrs: number;
  cost: number;
  note: string;
}

export interface SparePart {
  id: string;
  name: string;
  qty: number;
  min: number;
  unit: string;
  rate: number;
}

export interface Truck {
  id: string;
  regNo: string;
  owned: boolean;
  driver: string;
  capacityKg: number;
  status: "available" | "on_trip" | "service";
}

export interface Trip {
  id: string;
  date: string;
  truckId: string;
  direction: "inbound" | "outbound";
  from: string;
  to: string;
  kg: number;
  freight: number;
  ref: string;
}

export interface ContractJob {
  id: string;
  date: string;
  trader: string;
  varietyId: string;
  paddyKg: number;
  chargePerMaund: number;
  riceReturnedKg: number;
  status: "received" | "milling" | "ready" | "delivered";
  billed: number;
  deliveredOn?: string;
}

export interface Licence {
  id: string;
  name: string;
  authority: string;
  number: string;
  expiry: string;
}

export interface GovContract {
  id: string;
  ref: string;
  office: string;
  season: string;
  quotaKg: number;
  deliveredKg: number;
  rate: number;
  billed: number;
  received: number;
}

export interface BagStock {
  item: string;
  label: string;
  inStock: number;
  withDealers: number;
  rate: number;
  min: number;
}

export interface Loan {
  bank: string;
  account: string;
  ccLimit: number;
  marginPct: number; // bank margin on stock
  rate: number; // annual %
  outstanding: number;
  monthInterest: number;
  /** End-of-day CC balance, used to accrue interest on actual balances. */
  balanceLog?: { date: string; balance: number }[];
}

export interface StockCount {
  id: string;
  date: string;
  godownId: string;
  item: string;
  systemKg: number;
  physicalKg: number;
  countedBy: string;
  lotId?: string;
  adjustmentId?: string;
}

export type VisitPurpose = "paddy_in" | "rice_out" | "byproduct_out" | "service" | "visitor";

export interface Weighment {
  id: string;
  at: string; // "YYYY-MM-DD HH:MM"
  kind: "gross" | "tare";
  kg: number;
  mode: "scale" | "manual";
  reason?: string; // why the weight was typed instead of read from the scale
  status: "ok" | "pending" | "approved" | "rejected";
  approvalId?: string;
  by: Role;
}

export interface GateVisit {
  id: string;
  vehicleNo: string;
  driver: { name: string; phone?: string; licence?: string };
  purpose: VisitPurpose;
  party: string;
  refKind?: "receipt" | "order" | "po";
  refId?: string;
  supplierId?: string;
  varietyId?: string;
  declaredKg?: number; // supplier challan weight (in) or order quantity (out)
  arrivedAt: string;
  inAt?: string;
  outAt?: string;
  status: "waiting" | "inside" | "exited" | "denied";
  weighments: Weighment[];
  photo?: string; // data URL, or a CCTV snapshot reference
  camera?: string;
  check?: { bags: number; bagKg: number; ok: boolean; note: string; by: Role; at: string };
  gatePass?: { no: string; issuedAt: string; usedAt?: string };
  denyReason?: string;
  flags?: string[]; // alerts raised by security during the visit
}

export interface TruckTare {
  truckNo: string;
  tareKg: number;
  tareLog?: { date: string; kg: number; ref: string }[];
  photo?: string;
  driver?: string;
  driverPhone?: string;
  licence?: string;
  owner?: string;
  capacityKg?: number;
  kind?: "truck" | "mini-truck" | "trawler" | "nosimon";
  registeredOn?: string;
  blocked?: boolean;
}

export interface JLine {
  account: string;
  dr: number;
  cr: number;
  cc?: string; // cost centre
  branch?: string;
  party?: { kind: "customer" | "supplier"; id: string };
  memo?: string;
}

export type JournalType = "OB" | "JV" | "DV" | "CV" | "CONTRA" | "CN" | "DN" | "PUR" | "PAY" | "RCV" | "EXP" | "PRD" | "SAL" | "INV" | "COGS" | "RET" | "CC" | "ADJ" | "DEP" | "ACR" | "TAX" | "WO" | "CLS";

export interface Journal {
  id: string;
  date: string;
  type: JournalType;
  ref: string;
  narration: string;
  lines: JLine[];
  system?: boolean; // generated from business transactions
  by?: Role;
  status?: "draft" | "posted" | "rejected"; // drafts wait for approval and stay out of the books
}

export interface Budget {
  id: string;
  fy: string;
  kind: "sales" | "production" | "procurement" | "expense" | "department";
  head: string; // GL account, cost centre or product group
  label: string;
  unit: "tk" | "t";
  monthly: number[]; // Jul … Jun
  status: "draft" | "submitted" | "approved" | "rejected";
  by: Role;
  approvedBy?: Role;
  version: number;
  note?: string;
}

export interface TaxRecord {
  id: string;
  date: string;
  kind: "VAT-out" | "VAT-in" | "VDS" | "AIT" | "TDS";
  party: string;
  ref: string;
  base: number;
  rate: number;
  amount: number;
  period: string; // YYYY-MM
  challanNo?: string;
  depositedOn?: string;
}

export interface Contra {
  date: string;
  from: "cash" | "bank" | "bkash" | "nagad";
  to: "cash" | "bank" | "bkash" | "nagad";
  amount: number;
  note: string;
}

export interface Balances {
  cash: number;
  bank: number;
  bkash: number;
  nagad: number;
}
