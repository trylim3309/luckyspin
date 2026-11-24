// Admin dark/light theme, persisted per browser. Toggled by the sun/moon
// button in the admin header; also applied pre-paint by an inline script in
// src/app/(admin)/layout.tsx so a stored dark theme doesn't flash light.
const STORAGE_KEY = "admin-theme";

export type AdminTheme = "light" | "dark";

export function readStoredAdminTheme(): AdminTheme {
  try {
    return localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function applyAdminTheme(theme: AdminTheme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // private mode / storage disabled — theme just won't persist
  }
}
