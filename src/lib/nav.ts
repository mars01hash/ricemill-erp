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

const ALL: Role[] = ["owner", "manager", "gate", "qc", "accountant", "sales", "godown"];

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: "LayoutDashboard", roles: ALL },
      { href: "/approvals/", label: "Approvals", icon: "BadgeCheck", roles: ["owner", "manager"] },
      { href: "/leakage/", label: "Leakage Control", icon: "ShieldAlert", roles: ["owner", "manager"] },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/gate/", label: "Gate & Weighbridge", icon: "Scale", roles: ["owner", "manager", "gate", "qc"] },
      { href: "/procurement/", label: "Paddy Procurement", icon: "Wheat", roles: ["owner", "manager", "accountant", "gate"] },
      { href: "/margin/", label: "Margin Calculator", icon: "Calculator", roles: ["owner", "manager"] },
      { href: "/production/", label: "Production Batches", icon: "Factory", roles: ["owner", "manager", "qc"] },
      { href: "/qc/", label: "Quality Control", icon: "FlaskConical", roles: ["owner", "manager", "qc"] },
      { href: "/inventory/", label: "Stock & Godowns", icon: "Warehouse", roles: ["owner", "manager", "godown", "accountant"] },
      { href: "/bags/", label: "Bags & Packaging", icon: "Package", roles: ["owner", "manager", "godown"] },
    ],
  },
  {
    label: "Commercial",
    items: [
      { href: "/sales/", label: "Sales Orders", icon: "ShoppingCart", roles: ["owner", "manager", "sales", "accountant", "godown"] },
      { href: "/customers/", label: "Customers", icon: "Users", roles: ["owner", "manager", "sales", "accountant"] },
      { href: "/government/", label: "Government Supply", icon: "Landmark", roles: ["owner", "manager", "sales"] },
      { href: "/contract-milling/", label: "Contract Milling", icon: "Handshake", roles: ["owner", "manager"] },
      { href: "/transport/", label: "Transport", icon: "Truck", roles: ["owner", "manager", "sales", "godown"] },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/accounts/", label: "Accounts & Finance", icon: "BookOpen", roles: ["owner", "accountant"] },
      { href: "/collections/", label: "Collections", icon: "HandCoins", roles: ["owner", "accountant", "sales"] },
      { href: "/bank/", label: "Bank & CC Loan", icon: "Building2", roles: ["owner", "accountant"] },
      { href: "/cheques/", label: "Cheque Register", icon: "ReceiptText", roles: ["owner", "accountant"] },
      { href: "/reports/", label: "Reports", icon: "FileBarChart", roles: ["owner", "manager", "accountant"] },
    ],
  },
  {
    label: "Support",
    items: [
      { href: "/hr/", label: "HR & Payroll", icon: "IdCard", roles: ["owner", "manager", "accountant"] },
      { href: "/maintenance/", label: "Maintenance & Utilities", icon: "Wrench", roles: ["owner", "manager"] },
      { href: "/compliance/", label: "Compliance", icon: "FileCheck2", roles: ["owner", "manager", "accountant"] },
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
];
