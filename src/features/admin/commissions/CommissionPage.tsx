"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Target, Plus, Pencil, Trash2 } from "lucide-react";

const TEAM_COLORS: Record<string, string> = {
  KING88: "#9333EA",
  SKY24: "#3B82F6",
  B88: "#F97316",
};

const TARGET_TYPES: Record<string, string> = {
  balance: "Balance",
  number: "Number",
  projects: "Projects",
  spins: "Spins",
  other: "Other",
};

const PRIZE_TYPES: Record<string, string> = {
  money: "Money",
  gift: "Gift",
  bonus: "Bonus",
};

interface Plan {
  id: string;
  title: string;
  teams: string[];
  agentId: string | null;
  targetType: string;
  targetValue: number;
  periodStart: string | null;
  periodEnd: string | null;
  prizeType: string;
  prizeMode?: string | null;
  prizeValue: number;
  rank1Prize: number;
  rank2Prize: number;
  rank3Prize: number;
  prizeNote: string | null;
  isActive: boolean;
}

export default function CommissionPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState<Plan | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    title: string;
    teams: string[];
    targetType: string;
    targetValue: string;
    periodStart: string;
    periodEnd: string;
    prizeType: string;
    prizeMode: string;
    prizeValue: string;
    rank1: string;
    rank2: string;
    rank3: string;
    prizeNote: string;
    unlimited: boolean;
    isActive: boolean;
  }>({
    title: "",
    teams: ["KING88"] as string[],
    targetType: "balance",
    targetValue: "",
    periodStart: "",
    periodEnd: "",
    prizeType: "money",
    prizeMode: "fixed",
    prizeValue: "",
    rank1: "",
    rank2: "",
    rank3: "",
    prizeNote: "",
    unlimited: true,
    isActive: true,
  });

  useEffect(() => {
    // Direct-URL guard: needs SUPER_ADMIN, no restrictions, or "promotions"/"settings"
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        const a = data?.admin;
        const ok =
          a?.role === "SUPER_ADMIN" ||
          !a?.permissions ||
          (a.permissions.length === 0 ? true : ["sale_commission", "settings"].some((g) => a.permissions.includes(g)));
        if (!ok) router.push("/admin/dashboard");
      })
      .catch(() => {});
    fetchPlans();
  }, [router]);

  const fetchPlans = async () => {
    try {
      const res = await fetch("/api/admin/sale-commissions", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setPlans(data.plans);
        setLoadError(null);
      } else {
        setLoadError(`Failed to load plans (HTTP ${res.status})`);
      }
    } catch (err) {
      setLoadError("Network error while loading plans");
      console.error("Failed to fetch plans:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const openCreate = () => {
    setEditingPlan(null);
    setFormData({
      title: "",
      teams: ["KING88"],
      targetType: "balance",
      targetValue: "",
      periodStart: "",
      periodEnd: "",
      prizeType: "money",
      prizeMode: "fixed",
      prizeValue: "",
      rank1: "",
      rank2: "",
      rank3: "",
      prizeNote: "",
      unlimited: true,
      isActive: true,
    });
    setIsDialogOpen(true);
  };

  const openEdit = (plan: Plan) => {
    setEditingPlan(plan);
    setFormData({
      title: plan.title,
      teams: plan.teams && plan.teams.length > 0 ? plan.teams : ["KING88"],
      targetType: plan.targetType || "balance",
      targetValue: String(plan.targetValue || ""),
      periodStart: plan.periodStart ? plan.periodStart.slice(0, 10) : "",
      periodEnd: plan.periodEnd ? plan.periodEnd.slice(0, 10) : "",
      unlimited: !plan.periodStart && !plan.periodEnd,
      prizeType: plan.prizeType || "money",
      prizeMode: plan.prizeMode || "fixed",
      prizeValue: String(plan.prizeValue || ""),
      rank1: plan.rank1Prize ? String(plan.rank1Prize) : "",
      rank2: plan.rank2Prize ? String(plan.rank2Prize) : "",
      rank3: plan.rank3Prize ? String(plan.rank3Prize) : "",
      prizeNote: plan.prizeNote || "",
      isActive: plan.isActive ?? true,
    });
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.title.trim()) {
      alert("Plan title is required");
      return;
    }
    const method = editingPlan ? "PUT" : "POST";
    const body: Record<string, unknown> = {
      title: formData.title.trim(),
      teams: formData.teams,
      targetType: formData.targetType,
      targetValue: Number(formData.targetValue) || 0,
      periodStart: formData.unlimited ? null : formData.periodStart || null,
      periodEnd: formData.unlimited ? null : formData.periodEnd || null,
      prizeType: formData.prizeType,
      prizeMode: formData.prizeMode,
      prizeValue: Number(formData.prizeValue) || 0,
      rank1Prize: Number(formData.rank1) || 0,
      rank2Prize: Number(formData.rank2) || 0,
      rank3Prize: Number(formData.rank3) || 0,
      prizeNote: formData.prizeNote.trim() || null,
      isActive: formData.isActive,
    };
    if (editingPlan) body.id = editingPlan.id;
    const res = await fetch("/api/admin/sale-commissions", {
      method,
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to save plan");
      return;
    }
    setIsDialogOpen(false);
    fetchPlans();
  };

  const handleDelete = async () => {
    if (!deletingPlan) return;
    const res = await fetch(`/api/admin/sale-commissions?id=${deletingPlan.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to delete plan");
      return;
    }
    setIsDeleteOpen(false);
    fetchPlans();
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center shadow-[0_4px_14px_rgba(249,115,22,0.12)]">
            <Target style={{ width: 20, height: 20, color: "#F97316" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Sale Commission</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">Commission prize plans for sales agents</p>
          </div>
        </div>
        <Button
          onClick={openCreate}
          className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(37,99,235,0.28)] hover:shadow-[0_8px_22px_rgba(37,99,235,0.36)] hover:opacity-95"
          style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}
        >
          <Plus className="w-4 h-4 mr-2" />
          New Plan
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#2563EB]/25 border-t-[#2563EB]" />
        </div>
      ) : loadError ? (
        <div className="bg-white rounded-2xl border border-red-200 bg-red-50 p-6 flex flex-col items-center gap-2 text-center">
          <p className="text-[14px] font-semibold text-red-600">{loadError}</p>
          <p className="text-[12px] text-[#8A8FA3]">
            Your account may not have the Sale Commission permission, or the request failed. Ask an admin to grant it.
          </p>
          <Button onClick={fetchPlans} className="h-9 rounded-lg text-white text-[13px] font-semibold" style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}>
            Retry
          </Button>
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-2xl border border-[#EAEBF1] p-10 flex flex-col items-center gap-3 bg-white text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center">
            <Target style={{ width: 24, height: 24, color: "#F97316" }} />
          </div>
          <p className="text-[15px] font-semibold text-[#1A1D27]">No commission plans yet</p>
          <p className="text-[12.5px] text-[#8A8FA3] max-w-sm">
            Create a prize plan: pick a target type (balance, number, projects…), set the target value, and choose the prize the agent earns.
          </p>
          <Button onClick={openCreate} className="h-9 rounded-lg text-white text-[13px] font-semibold" style={{ background: "linear-gradient(135deg, #2563EB 0%, #3B82F6 100%)" }}>
            <Plus className="w-4 h-4 mr-1.5" />
            Create first plan
          </Button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] overflow-hidden shadow-[0_1px_2px_rgba(15,20,40,0.04)]">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#FAFBFD] text-[11px] uppercase tracking-wider text-[#8A8FA3]">
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Target</th>
                <th className="px-4 py-3 font-semibold">Prize</th>
                <th className="px-4 py-3 font-semibold">Period</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((plan) => {
                const ttc = TEAM_COLORS[(plan.teams && plan.teams[0]) || ""] || "#6B7280";
                return (
                  <tr key={plan.id} className="border-t border-[#F1F2F6] hover:bg-[#FAFBFD] transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex flex-wrap gap-1">
                          {(plan.teams && plan.teams.length > 0 ? plan.teams : ["ALL"]).map((t) => {
                            const tc = TEAM_COLORS[t] || "#6B7280";
                            return (
                              <span key={t} className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: `${tc}16`, color: ttc }}>
                                {t}
                              </span>
                            );
                          })}
                        </div>
                        <span className="text-[13.5px] font-semibold text-[#1A1D27]">{plan.title}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[12.5px] text-[#5A6072]">
                        {TARGET_TYPES[plan.targetType] || plan.targetType}: <span className="font-semibold text-[#1A1D27] tabular-nums">{plan.targetValue}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[12.5px] font-semibold text-[#10B981] tabular-nums">
                        {plan.prizeValue}
                      </span>
                      <span className="text-[11.5px] text-[#8A8FA3]">
                        {" "}{PRIZE_TYPES[plan.prizeType] || plan.prizeType}
                        {(plan as Plan & { prizeMode?: string }).prizeMode === "perNumber" ? ` / ${TARGET_TYPES[plan.targetType] || "unit"}` : ""}
                      </span>
                      {(plan as Plan & { prizeMode?: string }).prizeMode !== "perNumber" && plan.rank1Prize > 0 && (
                        <span className="block text-[10.5px] text-[#8A8FA3] tabular-nums">
                          🥇{plan.rank1Prize} 🥈{plan.rank2Prize} 🥉{plan.rank3Prize}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[#8A8FA3]">
                      {!plan.periodStart && !plan.periodEnd
                        ? "No limit"
                        : `${plan.periodStart ? plan.periodStart.slice(0, 10) : "…"} → ${plan.periodEnd ? plan.periodEnd.slice(0, 10) : "no end (unlimited)"}`}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                        style={{
                          background: plan.isActive ? "#EAF7EF" : "#FDF0F0",
                          border: `1px solid ${plan.isActive ? "#C9EDD5" : "#F5D5D5"}`,
                          color: plan.isActive ? "#15803D" : "#C43E3E",
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full" style={{ background: plan.isActive ? "#22C55E" : "#EF4444" }} />
                        {plan.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-0.5">
                        <Button variant="outline" size="sm" onClick={() => openEdit(plan)} title="Edit" className="rounded-lg">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button variant="destructive" size="sm" onClick={() => { setDeletingPlan(plan); setIsDeleteOpen(true); }} title="Delete" className="rounded-lg">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-lg p-0 overflow-hidden bg-white border-0 shadow-2xl rounded-2xl max-h-[92vh]">
          <div className="px-6 pt-5 pb-3 text-center border-b border-slate-100 bg-gradient-to-b from-[#FFF7ED]/70 to-white">
            <DialogTitle className="text-[16px] font-bold text-[#1A1D27] tracking-tight">
              {editingPlan ? "Edit Commission Plan" : "New Commission Plan"}
            </DialogTitle>
            <p className="text-[11.5px] text-[#868D9E] mt-0.5">Set the sales target and the prize for reaching it</p>
          </div>
          <div className="px-6 pt-4 pb-2 flex flex-col gap-3.5">
            <Input
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Plan title (e.g. October Agent Bonus)"
              className="h-9 rounded-lg border-[#E5E7EF] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/10 text-[13px]"
            />
            <div className="grid grid-cols-3 gap-2">
              {["KING88", "SKY24", "B88"].map((t) => {
                const on = formData.teams.includes(t);
                const tc = TEAM_COLORS[t] || "#F97316";
                return (
                  <label
                    key={t}
                    className={"inline-flex items-center justify-center h-9 rounded-lg text-[12px] font-bold transition-all " + (on ? "cursor-pointer" : "cursor-pointer")}
                    style={{
                      background: on ? `${tc}14` : "#F8FAFC",
                      border: `1.5px solid ${on ? `${tc}66` : "#EAECF2"}`,
                      color: on ? tc : "#8A8FA3",
                    }}
                  >
                    <input
                      type="checkbox"
                      className="hidden"
                      checked={on}
                      onChange={(e) => {
                        const updated = e.target.checked
                          ? [...formData.teams, t]
                          : formData.teams.filter((tm) => tm !== t);
                        setFormData({ ...formData, teams: updated });
                      }}
                    />
                    {t}
                  </label>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">Target By</label>
                <select
                  value={formData.targetType}
                  onChange={(e) => setFormData({ ...formData, targetType: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5E7EF] bg-white text-[13px] text-[#1A1D27] focus:border-[#2563EB] focus:outline-none"
                >
                  {Object.entries(TARGET_TYPES).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">Target Value</label>
                <Input
                  type="number"
                  value={formData.targetValue}
                  onChange={(e) => setFormData({ ...formData, targetValue: e.target.value })}
                  placeholder="e.g. 50"
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
            </div>
            <div className="inline-flex rounded-lg overflow-hidden border border-[#EAECF2] w-fit">
              <label
                className={"inline-flex items-center gap-1.5 px-4 h-8.5 cursor-pointer text-[11.5px] font-bold transition-colors " + (formData.unlimited ? "bg-[#EFF6FF] text-[#2563EB]" : "bg-[#F8FAFC] text-[#8A8FA3]")}
              >
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 rounded accent-[#2563EB]"
                  checked={formData.unlimited}
                  onChange={(e) => setFormData({ ...formData, unlimited: e.target.checked })}
                />
                Unlimited period (no dates)
              </label>
            </div>
            {!formData.unlimited && (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">Start Date</label>
                <Input
                  type="date"
                  value={formData.periodStart}
                  onChange={(e) => setFormData({ ...formData, periodStart: e.target.value })}
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">End Date</label>
                <Input
                  type="date"
                  value={formData.periodEnd}
                  onChange={(e) => setFormData({ ...formData, periodEnd: e.target.value })}
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
            </div>
            )}
            <div className="inline-flex rounded-lg overflow-hidden border border-[#EAECF2] w-fit">
              {([
                { key: "fixed", label: "Fixed Prize" },
                { key: "perNumber", label: "Prize per Number" },
              ]).map((opt) => {
                const on = formData.prizeMode === opt.key;
                return (
                  <label
                    key={opt.key}
                    className="inline-flex items-center gap-1.5 px-4 h-8.5 cursor-pointer text-[11.5px] font-bold transition-colors"
                    style={{ background: on ? "#EFF6FF" : "#F8FAFC", color: on ? "#2563EB" : "#8A8FA3" }}
                  >
                    <input
                      type="radio"
                      className="hidden"
                      checked={on}
                      onChange={() => setFormData({ ...formData, prizeMode: opt.key })}
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">Prize Type</label>
                <select
                  value={formData.prizeType}
                  onChange={(e) => setFormData({ ...formData, prizeType: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5E7EF] bg-white text-[13px] text-[#1A1D27] focus:border-[#2563EB] focus:outline-none"
                >
                  {Object.entries(PRIZE_TYPES).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">
                  {formData.prizeMode === "perNumber" ? "Prize per Unit" : "Prize Value"}
                </label>
                <Input
                  type="number"
                  value={formData.prizeValue}
                  onChange={(e) => setFormData({ ...formData, prizeValue: e.target.value })}
                  placeholder={formData.prizeMode === "perNumber" ? "e.g. 2 per 1" : "e.g. 100"}
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
            </div>
            {formData.prizeMode === "fixed" && (
            <div className="grid grid-cols-3 gap-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">1st Place</label>
                <Input
                  type="number"
                  value={formData.rank1}
                  onChange={(e) => setFormData({ ...formData, rank1: e.target.value })}
                  placeholder="0"
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">2nd Place</label>
                <Input
                  type="number"
                  value={formData.rank2}
                  onChange={(e) => setFormData({ ...formData, rank2: e.target.value })}
                  placeholder="0"
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-[#8A8FA3] uppercase tracking-wider">3rd Place</label>
                <Input
                  type="number"
                  value={formData.rank3}
                  onChange={(e) => setFormData({ ...formData, rank3: e.target.value })}
                  placeholder="0"
                  className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
                />
              </div>
            </div>
            )}
            <Input
              value={formData.prizeNote}
              onChange={(e) => setFormData({ ...formData, prizeNote: e.target.value })}
              placeholder="Prize note (optional)"
              className="h-9 rounded-lg border-[#E5E7EF] text-[13px]"
            />
            <div className="inline-flex rounded-lg overflow-hidden border border-[#EAECF2] w-fit">
              {([true, false] as const).map((active) => {
                const on = formData.isActive === active;
                return (
                  <label
                    key={String(active)}
                    className="inline-flex items-center gap-1.5 px-4 h-8.5 cursor-pointer text-[11.5px] font-bold transition-colors"
                    style={{ background: on ? (active ? "#10B98114" : "#EF444414") : "#F8FAFC", color: on ? (active ? "#10B981" : "#EF4444") : "#8A8FA3" }}
                  >
                    <input
                      type="radio"
                      className="hidden"
                      checked={on}
                      onChange={() => setFormData({ ...formData, isActive: active })}
                    />
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: "currentColor" }} />
                    {active ? "Active" : "Inactive"}
                  </label>
                );
              })}
            </div>
          </div>
          <DialogFooter className="px-6 py-3.5 bg-[#FAFBFD] border-t border-slate-100 !justify-between !mx-0 !mb-0 rounded-b-2xl">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsDialogOpen(false)}
              className="h-9.5 rounded-lg text-[#5A6172] hover:bg-slate-100 hover:text-[#1A1D27] px-4"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              className="h-9.5 rounded-lg text-white font-semibold px-6 shadow-lg shadow-[#2563EB]/25 transition-all hover:shadow-[#2563EB]/40 hover:-translate-y-px"
              style={{ background: "linear-gradient(135deg, #1D4ED8 0%, #8B5CF6 100%)" }}
            >
              {editingPlan ? "Update Plan" : "Create Plan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent>
          <DialogFooter className="pt-2 flex-col gap-2 !items-center sm:!items-end">
            <DialogTitle>Delete commission plan</DialogTitle>
            <p className="text-[13px] text-[#5A6072] text-left w-full">
              Delete “{deletingPlan?.title}”? This cannot be undone.
            </p>
            <div className="flex gap-2 justify-end w-full pt-1">
              <Button variant="outline" onClick={() => setIsDeleteOpen(false)} className="h-9.5 rounded-lg border-[#E2E8F0]">Cancel</Button>
              <Button variant="destructive" onClick={handleDelete} className="h-9.5 rounded-lg bg-red-500 hover:bg-red-600">Delete</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Link href="/admin/promotions" className="hidden" />
    </div>
  );
}
