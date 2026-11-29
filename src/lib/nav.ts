import type { Role } from "./types";

export interface NavItem {
  href: string;
  label: string;
  icon: string; // lucide icon name, mapped in Sidebar
  roles: Role[];
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

const ALL: Role[] = ["owner", "manager", "gate", "qc", "accountant", "sales", "godown", "security"];

// Ordered along the mill's flow: plan and buy paddy → receive it at the gate → store and mill it → sell and deliver → account for it.
export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: "LayoutDashboard", roles: ALL },
      { href: "/approvals/", label: "Approvals", icon: "BadgeCheck", roles: ["owner", "manager"] },
      { href: "/ai/", label: "AI Intelligence", icon: "BrainCircuit", roles: ["owner", "manager", "accountant"] },
      { href: "/reports/", label: "Reports", icon: "FileBarChart", roles: ["owner", "manager", "accountant"] },
    ],
  },
  {
    label: "Procurement",
    items: [
      { href: "/suppliers/", label: "Farmers & Suppliers", icon: "Tractor", roles: ["owner", "manager", "accountant", "gate"] },
      { href: "/margin/", label: "Margin Calculator", icon: "Calculator", roles: ["owner", "manager"] },
      { href: "/procurement/", label: "Paddy Procurement", icon: "Wheat", roles: ["owner", "manager", "accountant", "gate"] },
    ],
  },
  {
    label: "Gate & Quality",
    items: [
      { href: "/security/", label: "Security Desk", icon: "ShieldCheck", roles: ["owner", "manager", "gate", "security"] },
      { href: "/gate/", label: "Gate & Weighbridge", icon: "Scale", roles: ["owner", "manager", "gate", "qc", "godown"] },
      { href: "/qc/", label: "Quality Control", icon: "FlaskConical", roles: ["owner", "manager", "qc"] },
    ],
  },
  {
    label: "Production & Stock",
    items: [
      { href: "/inventory/", label: "Stock & Godowns", icon: "Warehouse", roles: ["owner", "manager", "godown", "accountant"] },
      { href: "/parboiling/", label: "Parboiling & Drying", icon: "Flame", roles: ["owner", "manager", "qc"] },
      { href: "/production/", label: "Production Batches", icon: "Factory", roles: ["owner", "manager", "qc"] },
      { href: "/contract-milling/", label: "Contract Milling", icon: "Handshake", roles: ["owner", "manager"] },
      { href: "/packing/", label: "Finished Goods & Packing", icon: "PackageCheck", roles: ["owner", "manager", "godown", "qc"] },
      { href: "/bags/", label: "Bags & Packaging", icon: "Package", roles: ["owner", "manager", "godown"] },
      { href: "/byproducts/", label: "By-products", icon: "Recycle", roles: ["owner", "manager", "godown", "sales", "accountant"] },
    ],
  },
  {
    label: "Sales & Distribution",
    items: [
      { href: "/customers/", label: "Customers", icon: "Users", roles: ["owner", "manager", "sales", "accountant"] },
      { href: "/sales/", label: "Sales Orders", icon: "ShoppingCart", roles: ["owner", "manager", "sales", "accountant", "godown"] },
      { href: "/dealers/", label: "Dealers & Distribution", icon: "Store", roles: ["owner", "manager", "sales", "accountant"] },
      { href: "/government/", label: "Government Supply", icon: "Landmark", roles: ["owner", "manager", "sales"] },
      { href: "/transport/", label: "Transport", icon: "Truck", roles: ["owner", "manager", "sales", "godown"] },
      { href: "/collections/", label: "Collections", icon: "HandCoins", roles: ["owner", "accountant", "sales"] },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/accounts/", label: "Accounts & Finance", icon: "BookOpen", roles: ["owner", "accountant"] },
      { href: "/cashbank/", label: "Cash & Bank", icon: "Wallet", roles: ["owner", "accountant"] },
      { href: "/cheques/", label: "Cheque Register", icon: "ReceiptText", roles: ["owner", "accountant"] },
      { href: "/arap/", label: "Receivables & Payables", icon: "ArrowLeftRight", roles: ["owner", "accountant", "manager"] },
      { href: "/bank/", label: "Bank & CC Loan", icon: "Building2", roles: ["owner", "accountant"] },
      { href: "/ledger/", label: "General Ledger", icon: "BookOpenCheck", roles: ["owner", "accountant"] },
      { href: "/tax/", label: "Tax & VAT", icon: "Percent", roles: ["owner", "accountant"] },
      { href: "/costing/", label: "Costing & Profitability", icon: "ChartPie", roles: ["owner", "manager", "accountant"] },
      { href: "/budget/", label: "Budget & Control", icon: "Target", roles: ["owner", "manager", "accountant"] },
    ],
  },
  {
    label: "People & Plant",
    items: [
      { href: "/hr/", label: "HR & Payroll", icon: "IdCard", roles: ["owner", "manager", "accountant"] },
      { href: "/maintenance/", label: "Maintenance & Utilities", icon: "Wrench", roles: ["owner", "manager"] },
      { href: "/compliance/", label: "Compliance", icon: "FileCheck2", roles: ["owner", "manager", "accountant"] },
    ],
  },
  {
    label: "Administration",
    items: [
      { href: "/setup/", label: "Master Data & Setup", icon: "Database", roles: ["owner", "manager", "accountant"] },
      { href: "/admin/", label: "Admin", icon: "Settings", roles: ["owner"] },
    ],
  },
];

export const ROLES: { id: Role; label: string; person: string }[] = [
  { id: "owner", label: "Owner / MD", person: "Alhaj Nurul Absar" },
  { id: "manager", label: "Mill Manager", person: "Engr. Kamrul Hasan" },
  { id: "gate", label: "Weighbridge Operator", person: "Md. Selim" },
  { id: "qc", label: "QC Officer", person: "Nasrin Akter" },
  { id: "accountant", label: "Accountant", person: "Abu Taher, ACCA" },
  { id: "sales", label: "Sales Officer", person: "Rashed Chowdhury" },
  { id: "godown", label: "Godown Keeper", person: "Monir Hossain" },
  { id: "security", label: "Security Guard", person: "Md. Jalal Uddin" },
];
