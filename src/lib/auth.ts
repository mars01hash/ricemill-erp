"use client";

/**
 * Demo authentication for the static prototype.
 * Users, password hashes and the session live in the browser (localStorage).
 * This is NOT production security: in Phase 2 this moves to a server
 * (hashed passwords in the database, HTTP-only session cookies, rate limiting).
 *
 * Password hash = SHA-256("tb-erp:" + username + ":" + password).
 * Demo account credentials are listed in README.md ("Demo accounts").
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { safeLocalStorage } from "./idb-storage";
import { DEMO_TODAY } from "./config";
import { useDb, useUi } from "./store";
import type { Role } from "./types";

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  passwordHash: string;
  active: boolean;
  failed: number;
  lockedUntil: number | null;
  lastLogin: string | null;
  mustChange?: boolean;
}

export interface Session {
  userId: string;
  startedAt: number;
  expiresAt: number;
  remember: boolean;
}

export const MAX_ATTEMPTS = 5;
export const LOCK_MINUTES = 5;
const SESSION_HOURS = 8;
const REMEMBER_DAYS = 7;

const SEED_USERS: User[] = [
  { id: "U1", username: "nurul.absar", name: "Alhaj Nurul Absar", role: "owner", passwordHash: "78080cf71860f0c9b6aad5bfadeb25169b537a120a446245361e623277595c80" },
  { id: "U2", username: "kamrul.hasan", name: "Engr. Kamrul Hasan", role: "manager", passwordHash: "fa6e668d96f3226cbba64a42b102b6d89bd54641cdf609a9786697f244d7d48a" },
  { id: "U3", username: "selim", name: "Md. Selim", role: "gate", passwordHash: "b1c8d571c3cb478a552df75d70086e2791cc5d61f8adfaec50961210cb7d13b3" },
  { id: "U4", username: "nasrin.akter", name: "Nasrin Akter", role: "qc", passwordHash: "abf39855ecc251bc1067638f9e709a0b6128134e00f50e9e46a0a45745a90bbb" },
  { id: "U5", username: "abu.taher", name: "Abu Taher, ACCA", role: "accountant", passwordHash: "e369c395a8a720c470812d4b02d99dd1b6b6bd646a033d722fdcbe19d5eaa760" },
  { id: "U6", username: "rashed.chowdhury", name: "Rashed Chowdhury", role: "sales", passwordHash: "53815bb5640d06df95d9184aa5aa21834bf629e712bb59fe8e50b82b82c81211" },
  { id: "U7", username: "monir.hossain", name: "Monir Hossain", role: "godown", passwordHash: "a62a28f3efa8d0e070bebf91b2f2a0addb6395996ef2c2fa7ad2403e7ce5e22c" },
  { id: "U8", username: "jalal.uddin", name: "Md. Jalal Uddin", role: "security", passwordHash: "f3aea10dfa8d387e71a1a26672f2a7b70e723ebe39b66ff850c953b70a9ec9c3" },
].map((u) => ({ ...u, role: u.role as Role, active: true, failed: 0, lockedUntil: null, lastLogin: null }));

export async function hashPassword(username: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`tb-erp:${username.trim().toLowerCase()}:${password}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function nowStamp() {
  const d = new Date();
  return `${DEMO_TODAY} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function audit(action: string, ref: string, role?: Role) {
  useDb.setState((s) => ({
    audit: [{ id: `AU-${Date.now()}${Math.floor(Math.random() * 100)}`, at: nowStamp(), role: role ?? useUi.getState().role, action, ref }, ...s.audit],
  }));
}

/** One-shot message shown on the login page after a redirect. */
export function setFlash(msg: string) {
  try {
    sessionStorage.setItem("tb-auth-flash", msg);
  } catch {}
}
export function takeFlash(): string | null {
  try {
    const m = sessionStorage.getItem("tb-auth-flash");
    sessionStorage.removeItem("tb-auth-flash");
    return m;
  } catch {
    return null;
  }
}

export type LoginResult = { ok: true; user: User } | { ok: false; error: string; locked?: boolean; remaining?: number };

interface AuthState {
  users: User[];
  session: Session | null;
  login: (username: string, password: string, remember: boolean) => Promise<LoginResult>;
  logout: (reason?: "manual" | "expired") => void;
  currentUser: () => User | null;
  isValid: () => boolean;
  changePassword: (current: string, next: string) => Promise<{ ok: boolean; error?: string }>;
  setActive: (userId: string, active: boolean) => void;
  unlock: (userId: string) => void;
  resetPassword: (userId: string, temp: string) => Promise<void>;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      users: SEED_USERS,
      session: null,

      login: async (username, password, remember) => {
        const uname = username.trim().toLowerCase();
        const user = get().users.find((u) => u.username === uname);
        const generic = "Incorrect username or password.";
        if (!user) {
          audit(`Failed sign-in (unknown user "${uname}")`, "AUTH", "owner");
          return { ok: false, error: generic };
        }
        if (!user.active) {
          audit("Sign-in blocked: account deactivated", user.id, user.role);
          return { ok: false, error: "This account is deactivated. Contact your administrator." };
        }
        if (user.lockedUntil && user.lockedUntil > Date.now()) {
          const mins = Math.ceil((user.lockedUntil - Date.now()) / 60000);
          return { ok: false, locked: true, error: `Too many failed attempts. Account locked for ${mins} more minute${mins > 1 ? "s" : ""}.` };
        }
        const hash = await hashPassword(uname, password);
        if (hash !== user.passwordHash) {
          const failed = (user.lockedUntil && user.lockedUntil <= Date.now() ? 0 : user.failed) + 1;
          const locked = failed >= MAX_ATTEMPTS;
          set((s) => ({
            users: s.users.map((u) => (u.id === user.id ? { ...u, failed: locked ? 0 : failed, lockedUntil: locked ? Date.now() + LOCK_MINUTES * 60000 : null } : u)),
          }));
          audit(locked ? `Account locked after ${MAX_ATTEMPTS} failed sign-ins` : "Failed sign-in (wrong password)", user.id, user.role);
          if (locked) return { ok: false, locked: true, error: `Too many failed attempts. Account locked for ${LOCK_MINUTES} minutes.` };
          const remaining = MAX_ATTEMPTS - failed;
          return { ok: false, error: remaining <= 2 ? `${generic} ${remaining} attempt${remaining > 1 ? "s" : ""} left before the account is locked.` : generic, remaining };
        }
        const now = Date.now();
        const session: Session = { userId: user.id, startedAt: now, remember, expiresAt: now + (remember ? REMEMBER_DAYS * 864e5 : SESSION_HOURS * 3600e3) };
        set((s) => ({ session, users: s.users.map((u) => (u.id === user.id ? { ...u, failed: 0, lockedUntil: null, lastLogin: nowStamp() } : u)) }));
        useUi.getState().setRole(user.role);
        audit("Signed in", user.id, user.role);
        return { ok: true, user };
      },

      logout: (reason = "manual") => {
        const user = get().currentUser();
        if (user) audit(reason === "expired" ? "Session expired" : "Signed out", user.id, user.role);
        set({ session: null });
        useUi.getState().setSidebar(false);
        setFlash(reason === "expired" ? "Your session expired. Please sign in again." : "You have signed out.");
      },

      currentUser: () => {
        const s = get().session;
        return s ? (get().users.find((u) => u.id === s.userId) ?? null) : null;
      },

      isValid: () => {
        const s = get().session;
        if (!s || s.expiresAt <= Date.now()) return false;
        const u = get().users.find((x) => x.id === s.userId);
        return !!u && u.active;
      },

      changePassword: async (current, next) => {
        const user = get().currentUser();
        if (!user) return { ok: false, error: "Not signed in." };
        if ((await hashPassword(user.username, current)) !== user.passwordHash) return { ok: false, error: "Current password is incorrect." };
        if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return { ok: false, error: "New password must be at least 8 characters with letters and numbers." };
        if (next === current) return { ok: false, error: "New password must be different from the current one." };
        const passwordHash = await hashPassword(user.username, next);
        set((s) => ({ users: s.users.map((u) => (u.id === user.id ? { ...u, passwordHash, mustChange: false } : u)) }));
        audit("Changed own password", user.id, user.role);
        return { ok: true };
      },

      setActive: (userId, active) => {
        set((s) => ({ users: s.users.map((u) => (u.id === userId ? { ...u, active } : u)) }));
        audit(active ? "Activated user account" : "Deactivated user account", userId);
      },

      unlock: (userId) => {
        set((s) => ({ users: s.users.map((u) => (u.id === userId ? { ...u, failed: 0, lockedUntil: null } : u)) }));
        audit("Unlocked user account", userId);
      },

      resetPassword: async (userId, temp) => {
        const u = get().users.find((x) => x.id === userId);
        if (!u) return;
        const passwordHash = await hashPassword(u.username, temp);
        set((s) => ({ users: s.users.map((x) => (x.id === userId ? { ...x, passwordHash, mustChange: true, failed: 0, lockedUntil: null } : x)) }));
        audit("Reset user password", userId);
      },
    }),
    {
      name: "tb-erp-auth",
      version: 1,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (s) => ({ users: s.users, session: s.session }),
      // Accounts added to the seed after a browser saved its users still appear.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<AuthState>;
        const users = p.users ?? current.users;
        return { ...current, ...p, users: [...users, ...SEED_USERS.filter((u) => !users.some((x) => x.id === u.id))] };
      },
    },
  ),
);
