export type Role =
  | "owner"
  | "manager"
  | "gate"
  | "qc"
  | "accountant"
  | "sales"
  | "godown";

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
}

export interface Customer {
  id: string;
  name: string;
  type: "dealer" | "aratdar" | "retail" | "government" | "byproduct";
  district: string;
  phone: string;
  creditLimit: number;
  receivable: number;
}

export interface Broker {
  id: string;
  name: string;
  phone: string;
  ratePerMaund: number;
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
  bagSize: 50 | 25 | 10 | 5;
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
  kind: "credit_limit" | "discount" | "purchase" | "payment";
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
}

export interface TruckTare {
  truckNo: string;
  tareKg: number;
}

export interface Balances {
  cash: number;
  bank: number;
  bkash: number;
  nagad: number;
}
