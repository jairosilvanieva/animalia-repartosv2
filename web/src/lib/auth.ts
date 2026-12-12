"use client";

import { useSyncExternalStore } from "react";

export type User = { id: number; name: string; role: "administrador" | "local" | "chofer" };

const TOKEN = "animalia_token";
const USER = "animalia_user";
const listeners = new Set<() => void>();

let cachedRaw: string | null = null;
let cachedUser: User | null = null;

function readUser(): User | null {
  const raw = localStorage.getItem(USER);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedUser = raw ? (JSON.parse(raw) as User) : null;
  }
  return cachedUser;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getToken = () => localStorage.getItem(TOKEN);

export function setSession(token: string, user: User) {
  localStorage.setItem(TOKEN, token);
  localStorage.setItem(USER, JSON.stringify(user));
  listeners.forEach((listener) => listener());
}

export function clearSession() {
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(USER);
  listeners.forEach((listener) => listener());
}

/** undefined mientras carga en el navegador; null si no hay sesión. */
export function useUser(): User | null | undefined {
  return useSyncExternalStore<User | null | undefined>(subscribe, readUser, () => undefined);
}

export const isStaff = (user?: User | null) => user?.role === "administrador" || user?.role === "local";
