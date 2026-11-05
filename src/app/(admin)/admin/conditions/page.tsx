"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Atom } from "lucide-react";
import { Edit, Trash2, ToggleLeft, ToggleRight, Settings } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import useSWR from "swr";

interface SpinCondition {
  id: string;
  name: string;
  spinType: "FIXED" | "DAILY";
  maxSpins: number;
  maxSpinsPerDay: number;
  minBalanceRequired: number;
  zeroBalanceCanSpin: boolean;
  freeSpinEnabled: boolean;
  winCooldownMinutes: number;
  isActive: boolean;
  createdAt?: string;
  promotionId?: string | null;
  owner?: { id: string; title: string; team: string; gameType: string | null } | null;
}

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

// Compact Yes/No status chip (replaces raw ✅/❌ emojis in the table)
function BooleanChip({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold"
      style={{
        background: on ? "#EAF7EF" : "#F3F4F8",
        border: `1px solid ${on ? "#C9EDD5" : "#EAEBF1"}`,
        color: on ? "#15803D" : "#5A6072",
      }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: on ? "#22C55E" : "#9AA0B2" }} />
      {label}
    </span>
  );
}

export default function ConditionsPage() {
  const { data, isLoading, mutate } = useSWR<{ conditions: SpinCondition[] }>("/api/admin/conditions", fetcher);
  const { data: promotionsData, mutate: mutatePromotions } = useSWR<{ promotions: Array<{ id: string; title: string; gameType: string | null; team: string; spinConditionId: string | null }> }>(
    "/api/admin/promotions",
    fetcher
  );
  const gamePromotions = (promotionsData?.promotions || []).filter(p => p.gameType);
  const conditions = data?.conditions || [];

  // Per-game spin rules: each game owns a dedicated SpinCondition row.
  // Tab = game, panel edits that game's own rules inline.
  const [rulesTab, setRulesTab] = useState<string>("");
  const [rulesDraft, setRulesDraft] = useState({
    spinType: "FIXED" as "FIXED" | "DAILY",
    maxSpins: 10,
    maxSpinsPerDay: 10,
    minBalanceRequired: 0,
    zeroBalanceCanSpin: true,
    freeSpinEnabled: true,
    winCooldownMinutes: 0,
  });
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [isSavingRules, setIsSavingRules] = useState(false);
  const [isCreatingRules, setIsCreatingRules] = useState(false);

  const selectedGame = gamePromotions.find(g => g.id === rulesTab);
  const ownCondition = selectedGame ? conditions.find(c => c.promotionId === selectedGame.id) : undefined;

  const loadIntoDraft = (c?: SpinCondition) => {
    setRulesDraft({
      spinType: (c?.spinType as "FIXED" | "DAILY") || "FIXED",
      maxSpins: c?.maxSpins ?? 10,
      maxSpinsPerDay: c?.maxSpinsPerDay ?? 10,
      minBalanceRequired: c?.minBalanceRequired ?? 0,
      zeroBalanceCanSpin: c?.zeroBalanceCanSpin ?? true,
      freeSpinEnabled: c?.freeSpinEnabled ?? true,
      winCooldownMinutes: c?.winCooldownMinutes ?? 0,
    });
  };

  const selectRulesTab = (gameId: string) => {
    setRulesTab(gameId);
    setRulesError(null);
    const g = gamePromotions.find(x => x.id === gameId);
    const c = g ? conditions.find(cc => cc.promotionId === g.id) : undefined;
    loadIntoDraft(c);
  };

  // Reload the tab draft whenever rules data lands
  useEffect(() => {
    if (selectedGame) loadIntoDraft(ownCondition);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesTab, data?.conditions?.length]);

  // Pick the first game tab once games are loaded
  useEffect(() => {
    if (!rulesTab && gamePromotions.length > 0) selectRulesTab(gamePromotions[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gamePromotions.length]);

  const handleSaveRules = async () => {
    if (!selectedGame || !ownCondition) return;
    setIsSavingRules(true);
    setRulesError(null);
    try {
      const res = await fetch("/api/admin/conditions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: ownCondition.id, ...rulesDraft, isActive: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        mutate();
      } else {
        setRulesError(data.error || "Failed to save rules");
      }
    } catch {
      setRulesError("Network error — please try again");
    } finally {
      setIsSavingRules(false);
    }
  };

  const handleCreateRules = async () => {
    if (!selectedGame) return;
    setIsCreatingRules(true);
    setRulesError(null);
    try {
      const res = await fetch("/api/admin/conditions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ name: `${selectedGame.title} rules`, promotionId: selectedGame.id, ...rulesDraft, isActive: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        mutate();
        mutatePromotions();
      } else {
        setRulesError(data.error || "Failed to create dedicated rules");
      }
    } catch {
      setRulesError("Network error — please try again");
    } finally {
      setIsCreatingRules(false);
    }
  };

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingCondition, setEditingCondition] = useState<SpinCondition | null>(null);
  const [formData, setFormData] = useState({
    name: "", spinType: "FIXED" as "FIXED" | "DAILY", maxSpins: 10, maxSpinsPerDay: 10,
    minBalanceRequired: 0, zeroBalanceCanSpin: false, freeSpinEnabled: true, winCooldownMinutes: 0, isActive: true,
  });

  const handleOpenDialog = (condition?: SpinCondition) => {
    if (condition) {
      setEditingCondition(condition);
      setFormData({
        name: condition.name,
        spinType: (condition as any).spinType || "FIXED",
        maxSpins: (condition as any).maxSpins || 0,
        maxSpinsPerDay: condition.maxSpinsPerDay,
        minBalanceRequired: condition.minBalanceRequired,
        zeroBalanceCanSpin: condition.zeroBalanceCanSpin,
        freeSpinEnabled: condition.freeSpinEnabled,
        winCooldownMinutes: condition.winCooldownMinutes,
        isActive: condition.isActive,
      });
    } else {
      setEditingCondition(null);
      setFormData({
        name: "",
        spinType: "FIXED",
        maxSpins: 10,
        maxSpinsPerDay: 10,
        minBalanceRequired: 0,
        zeroBalanceCanSpin: false,
        freeSpinEnabled: true,
        winCooldownMinutes: 0,
        isActive: true,
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    try {
      const url = editingCondition ? "/api/admin/conditions" : "/api/admin/conditions";
      const method = editingCondition ? "PUT" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingCondition ? { id: editingCondition.id, ...formData } : formData),
        credentials: "include",
      });

      if (response.ok) {
        mutate();
        setIsDialogOpen(false);
      }
    } catch (error) {
      console.error("Failed to save condition:", error);
    }
  };

  const handleToggleActive = async (condition: SpinCondition) => {
    try {
      await fetch("/api/admin/conditions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: condition.id, isActive: !condition.isActive }),
        credentials: "include",
      });
      mutate();
    } catch (error) {
      console.error("Failed to toggle condition:", error);
    }
  };


  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center shadow-[0_4px_14px_rgba(124,77,241,0.10)]">
            <Settings style={{ width: 20, height: 20, color: "#7C4DF1" }} />
          </div>
          <div>
            <h1 className="text-[20px] font-bold text-[#1A1D27] leading-tight">Conditions</h1>
            <p className="text-[12.5px] text-[#8A8FA3] mt-0.5">
              Each game's own conditions — pick a game tab above to edit its rules
            </p>
          </div>
        </div>
      </div>

      {/* Per-game spin rules: tab per game, edits that game's OWN rules */}
      {/* Standalone conditions for the deposit flow are view/edit only —
          games create their own rules automatically */}
      {gamePromotions.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] shadow-[0_1px_3px_rgba(15,20,40,0.05)] p-4">
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1 flex-wrap">
            {gamePromotions.map((g) => (
              <button
                key={g.id}
                onClick={() => selectRulesTab(g.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                  rulesTab === g.id
                    ? "bg-white text-[#6D41D7] shadow-sm"
                    : "text-[#6B7280] hover:text-[#495057]"
                }`}
              >
                {g.title}
                <span className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider bg-[#E9EAF0] text-[#8A8FA3]">
                  {g.team}
                </span>
              </button>
            ))}
          </div>

          {selectedGame && (
            <div className="mt-4">
              {rulesError && (
                <div className="mb-3 p-3 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E]">
                  {rulesError}
                </div>
              )}

              {!ownCondition ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-[12.5px] text-[#6B7280]">
                    This game has no own conditions yet (it was playing the global default).
                  </p>
                  <Button
                    onClick={handleCreateRules}
                    disabled={isCreatingRules}
                    className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90 disabled:opacity-50"
                    style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
                  >
                    {isCreatingRules ? "Creating..." : "Create Rules"}
                  </Button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-[#3D4354] uppercase tracking-wide">Type</label>
                      <Select value={rulesDraft.spinType} onValueChange={(v) => setRulesDraft({ ...rulesDraft, spinType: (v || "FIXED") as "FIXED" | "DAILY" })}>
                        <SelectTrigger className="h-10 rounded-lg">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="FIXED">Fixed (total spins)</SelectItem>
                          <SelectItem value="DAILY">Daily (per day)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {rulesDraft.spinType === "FIXED" ? (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-[#3D4354] uppercase tracking-wide">Total spins</label>
                        <Input type="number" min="0" value={rulesDraft.maxSpins} onChange={(e) => setRulesDraft({ ...rulesDraft, maxSpins: parseInt(e.target.value) || 0 })} className="h-10 rounded-lg" />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-semibold text-[#3D4354] uppercase tracking-wide">Spins per day</label>
                        <Input type="number" min="0" value={rulesDraft.maxSpinsPerDay} onChange={(e) => setRulesDraft({ ...rulesDraft, maxSpinsPerDay: parseInt(e.target.value) || 0 })} className="h-10 rounded-lg" />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-[#3D4354] uppercase tracking-wide">Min balance</label>
                      <Input type="number" step="0.01" value={rulesDraft.minBalanceRequired} onChange={(e) => setRulesDraft({ ...rulesDraft, minBalanceRequired: parseFloat(e.target.value) || 0 })} className="h-10 rounded-lg" />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-semibold text-[#3D4354] uppercase tracking-wide">Win cooldown (min)</label>
                      <Input type="number" min="0" value={rulesDraft.winCooldownMinutes} onChange={(e) => setRulesDraft({ ...rulesDraft, winCooldownMinutes: parseInt(e.target.value) || 0 })} className="h-10 rounded-lg" />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 mt-4">
                    <label className="flex items-center gap-2 text-[12.5px] font-medium text-[#495057]">
                      <input type="checkbox" checked={rulesDraft.zeroBalanceCanSpin} onChange={(e) => setRulesDraft({ ...rulesDraft, zeroBalanceCanSpin: e.target.checked })} />
                      Zero balance can spin
                    </label>
                    <label className="flex items-center gap-2 text-[12.5px] font-medium text-[#495057]">
                      <input type="checkbox" checked={rulesDraft.freeSpinEnabled} onChange={(e) => setRulesDraft({ ...rulesDraft, freeSpinEnabled: e.target.checked })} />
                      Free spin enabled
                    </label>
                    <div className="flex-1" />
                    <Button
                      variant="outline"
                      onClick={() => { loadIntoDraft(ownCondition); setRulesError(null); }}
                      disabled={isSavingRules}
                      className="h-10 rounded-lg border-[#E5E7EF] hover:bg-[#F3F4F8] disabled:opacity-50"
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={handleSaveRules}
                      disabled={isSavingRules}
                      className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90 disabled:opacity-50"
                      style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
                    >
                      {isSavingRules ? "Saving..." : "Save Rules"}
                    </Button>
                  </div>
                  <p className="mt-3 text-[11.5px] text-[#8A8FA3]">
                    These rules belong to <strong>“{selectedGame.title}”</strong> only ({selectedGame.team}) — changing them never affects another game.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : conditions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F6F3FE] border border-[#E8DFFB] flex items-center justify-center mb-4">
            <Settings style={{ width: 24, height: 24, color: "#B9A6F3" }} />
          </div>
          <p className="text-[13.5px] font-medium text-[#5A6072]">No conditions yet</p>
          <p className="text-[12px] text-[#A0A4B6] mt-1">Each game's conditions appear here; create games in Games Management</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {conditions.map((c) => {
            const color = "#7C4DF1";
            return (
              <div
                key={c.id}
                className="group bg-white rounded-2xl border border-[#EAEBF1] p-5 shadow-[0_1px_3px_rgba(15,20,40,0.05)] hover:border-[#E0D5FB] hover:shadow-[0_10px_28px_-12px_rgba(124,77,241,0.22)] transition-all"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-105"
                      style={{ background: `${color}0F`, border: `1px solid ${color}26` }}
                    >
                      <Atom style={{ width: 18, height: 18, color }} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#1A1D27] truncate">{c.name}</p>
                      <p className="text-[11px] text-[#8A8FA3] mt-0.5">
                        {c.spinType === "FIXED" ? "Fixed Spins" : "Daily Spins"}
                        {" • "}
                        {(c as any).owner
                          ? `Own rules of ${(c as any).owner.title}`
                          : "Standalone (deposit flow)"}
                      </p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold flex-shrink-0"
                    style={{
                      background: c.isActive ? "#EAF7EF" : "#F3F4F8",
                      border: `1px solid ${c.isActive ? "#C9EDD5" : "#EAEBF1"}`,
                      color: c.isActive ? "#15803D" : "#5A6072",
                    }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: c.isActive ? "#22C55E" : "#9AA0B2" }} />
                    {c.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                {/* Key facts */}
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">
                      {c.spinType === "FIXED" ? "Total Spins" : "Per Day"}
                    </p>
                    <p className="text-[15px] font-bold text-[#1A1D27] tabular-nums leading-tight mt-0.5">
                      {c.spinType === "FIXED" ? (c.maxSpins || 0) : c.maxSpinsPerDay}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#FAFBFD] border border-[#F1F2F6] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Min Balance</p>
                    <p className="text-[15px] font-bold text-[#1A1D27] tabular-nums leading-tight mt-0.5">
                      ${c.minBalanceRequired}
                    </p>
                  </div>
                </div>

                <div className="flex items-center flex-wrap gap-1.5 mt-3">
                  <BooleanChip on={c.freeSpinEnabled} label="Free Spot" />
                  <BooleanChip on={c.zeroBalanceCanSpin} label="Zero Balance" />
                  <span className="text-[10.5px] text-[#8A8FA3]">
                    {c.winCooldownMinutes ? `Cooldown ${c.winCooldownMinutes}m` : "No cooldown"}
                  </span>
                </div>

                {/* Footer actions */}
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-[#F1F2F6]">
                  <span className="text-[10.5px] text-[#A0A4B6]">
                    Created {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "—"}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleToggleActive(c)}
                      className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                      title={c.isActive ? "Deactivate" : "Activate"}
                    >
                      {c.isActive ? (
                        <ToggleRight className="w-5 h-5 text-green-600" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-400" />
                      )}
                    </button>
                    <button
                      onClick={() => handleOpenDialog(c)}
                      className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors"
                      title="Edit"
                    >
                      <Edit className="w-4 h-4 text-[#5A6072]" />
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Delete condition "${c.name}"?`)) {
                          fetch(`/api/admin/conditions?id=${c.id}`, {
                            method: "DELETE",
                            credentials: "include",
                          }).then((res) => {
                            if (res.ok) mutate();
                          });
                        }
                      }}
                      className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingCondition ? "Edit Condition" : "Add New Condition"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Condition name"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Spin Type</label>
                <Select
                  value={formData.spinType}
                  onValueChange={(value) => setFormData({ ...formData, spinType: value as "FIXED" | "DAILY" })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FIXED">Fixed Spins</SelectItem>
                    <SelectItem value="DAILY">Daily Spins</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  {formData.spinType === "FIXED" ? "Total Spins" : "Spins Per Day"}
                </label>
                <Input
                  type="number"
                  value={formData.spinType === "FIXED" ? formData.maxSpins : formData.maxSpinsPerDay}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 0;
                    if (formData.spinType === "FIXED") {
                      setFormData({ ...formData, maxSpins: val });
                    } else {
                      setFormData({ ...formData, maxSpinsPerDay: val });
                    }
                  }}
                  min={0}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Min Balance Required ($)</label>
              <Input
                type="number"
                step="0.01"
                value={formData.minBalanceRequired}
                onChange={(e) => setFormData({ ...formData, minBalanceRequired: parseFloat(e.target.value) || 0 })}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Win Cooldown (minutes)</label>
                <Input
                  type="number"
                  value={formData.winCooldownMinutes}
                  onChange={(e) => setFormData({ ...formData, winCooldownMinutes: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="zeroBalanceCanSpin"
                  checked={formData.zeroBalanceCanSpin}
                  onChange={(e) => setFormData({ ...formData, zeroBalanceCanSpin: e.target.checked })}
                />
                <label htmlFor="zeroBalanceCanSpin" className="text-sm font-medium">
                  Allow spin with zero balance
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="freeSpinEnabled"
                  checked={formData.freeSpinEnabled}
                  onChange={(e) => setFormData({ ...formData, freeSpinEnabled: e.target.checked })}
                />
                <label htmlFor="freeSpinEnabled" className="text-sm font-medium">
                  Enable free spin
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isActive"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                />
                <label htmlFor="isActive" className="text-sm font-medium">
                  Active
                </label>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              className="h-10 rounded-lg border-[#E2E8F0]"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90"
              style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
            >
              {editingCondition ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}