export type Role = "SUPER_ADMIN" | "ADMIN" | "AGENT" | "TEAM_LEADER" | "MANAGER" | "VIEWER";

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  AGENT: "Agent",
  TEAM_LEADER: "Team Leader",
  MANAGER: "Manager",
  VIEWER: "Viewer",
};

export const ROLE_COLORS: Record<Role, string> = {
  SUPER_ADMIN: "#9333EA",
  ADMIN: "#1D4ED8",
  AGENT: "#3B82F6",
  TEAM_LEADER: "#10B981",
  MANAGER: "#F59E0B",
  VIEWER: "#6B7280",
};

// Default permissions per role - can be overridden per user
export const ROLE_DEFAULT_PERMISSIONS: Record<Role, string[]> = {
  SUPER_ADMIN: ["prizes", "conditions", "result_control", "users", "spin_history", "promotions", "team", "settings", "customers", "sb24"],
  ADMIN: ["prizes", "conditions", "result_control", "users", "spin_history", "promotions", "team", "settings", "customers", "sb24"],
  AGENT: ["customers", "spin_history"],
  TEAM_LEADER: ["customers", "spin_history", "team"],
  MANAGER: ["prizes", "conditions", "spin_history", "promotions", "team", "customers"],
  VIEWER: ["spin_history"],
};

export const PERMISSIONS = [
  { key: "prizes", label: "Prizes Management" },
  { key: "conditions", label: "Spin Conditions" },
  { key: "result_control", label: "Result Control" },
  { key: "users", label: "Accounts" },
  { key: "spin_history", label: "Spin History" },
  { key: "promotions", label: "Promotions" },
  { key: "sale_commission", label: "Sale Commission" },
  { key: "team", label: "Team Management" },
  { key: "settings", label: "Settings" },
  { key: "customers", label: "Customers" },
  { key: "sb24", label: "SB24" },
];

export async function downscaleToDataUrl(file: File, maxSize = 192): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas context");
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas.toDataURL("image/png");
}

export function roleInitials(user: { name?: string | null; fullName?: string | null }): string {
  if (/^[A-Za-z]/.test(user.name || "")) {
    return (user.name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
  }
  return (user.fullName || user.name || "?").trim().charAt(0).toUpperCase();
}
