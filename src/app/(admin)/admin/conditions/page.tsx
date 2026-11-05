"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Atom, Edit, Trash2, Settings, Gamepad2, Layers, PencilLine, ToggleLeft, ToggleRight } from "lucide-react";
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

interface GamePromotion {
  id: string;
  title: string;
  gameType: string | null;
  team: string;
}

const TEAM_COLORS: Record<string, string> = { KING88: "#9333EA", SKY24: "#3B82F6", B88: "#F97316" };

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

function BooleanChip({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
      style={{
        background: on ? "#EAF7EF" : "#F3F4F8",
        border: `1px solid ${on ? "#C9EDD5" : "#EAEBF1"}`,
        color: on ? "#15803D" : "#8A8FA3",
      }}
    >
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: on ? "#22C55E" : "#C9CDD9" }} />
      {label}
    </span>
  );
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-[#FAFBFD] border border-[#F1F2F6]">
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-[#3D4354]">{label}</p>
        <p className="text-[11px] text-[#8A8FA3]">{hint}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export default function ConditionsPage() {
  const { data, isLoading, mutate } = useSWR<{ conditions: SpinCondition[] }>("/api/admin/conditions", fetcher);
  const { data: promotionsData } = useSWR<{ promotions: GamePromotion[] }>("/api/admin/promotions", fetcher);
  const gamePromotions = (promotionsData?.promotions || []).filter(p => p.gameType);
  const conditions = data?.conditions || [];

  // Split: game-owned rows are the primary object; standalone rows are the
  // legacy deposit-flow templates (view/edit only).
  const ownedConditions = useMemo(() => conditions.filter(c => c.promotionId), [conditions]);
  const standaloneConditions = useMemo(() => conditions.filter(c => !c.promotionId), [conditions]);

  // ===== Per-game conditions editor (the only way to edit game rules) =====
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
  const ownCondition = selectedGame ? ownedConditions.find(c => c.promotionId === selectedGame.id) : undefined;
  // "Rules data ready" prevents the false state where a game looks rule-less
  // just because the list hadn't loaded yet
  const rulesDataReady = !isLoading;

  const draftEqualsSaved = useMemo(() => {
    if (!ownCondition) return false;
    return rulesDraft.spinType === ownCondition.spinType
      && rulesDraft.maxSpins === ownCondition.maxSpins
      && rulesDraft.maxSpinsPerDay === ownCondition.maxSpinsPerDay
      && rulesDraft.minBalanceRequired === ownCondition.minBalanceRequired
      && rulesDraft.zeroBalanceCanSpin === ownCondition.zeroBalanceCanSpin
      && rulesDraft.freeSpinEnabled === ownCondition.freeSpinEnabled
      && rulesDraft.winCooldownMinutes === ownCondition.winCooldownMinutes;
  }, [rulesDraft, ownCondition]);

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
  };

  // Re-sync the draft with saved values whenever tab or data changes
  useEffect(() => {
    const g = gamePromotions.find(x => x.id === rulesTab);
    if (g && !isLoading) loadIntoDraft(conditions.find(c => c.promotionId === g.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesTab, data?.conditions, gamePromotions.length, isLoading]);

  // Pick the first game tab once games are loaded
  useEffect(() => {
    if (!rulesTab && gamePromotions.length > 0) setRulesTab(gamePromotions[0].id);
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
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData.condition) {
        // Sync draft to what the server actually stored
        loadIntoDraft(resData.condition);
        mutate();
      } else {
        setRulesError(resData.error || "Failed to save conditions");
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
        body: JSON.stringify({ name: `${selectedGame.title} conditions`, promotionId: selectedGame.id, ...rulesDraft, isActive: true }),
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData.condition) {
        loadIntoDraft(resData.condition);
        mutate();
      } else {
        setRulesError(resData.error || "Failed to create conditions");
      }
    } catch {
      setRulesError("Network error — please try again");
    } finally {
      setIsCreatingRules(false);
    }
  };

  // ===== Standalone (deposit flow) conditions: legacy edit dialog =====
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCondition, setEditingCondition] = useState<SpinCondition | null>(null);
  const [standaloneError, setStandaloneError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "", spinType: "FIXED" as "FIXED" | "DAILY", maxSpins: 10, maxSpinsPerDay: 10,
    minBalanceRequired: 0, zeroBalanceCanSpin: false, freeSpinEnabled: true, winCooldownMinutes: 0, isActive: true,
  });

  const handleOpenDialog = (condition: SpinCondition) => {
    setEditingCondition(condition);
    setFormData({
      name: condition.name,
      spinType: (condition.spinType as "FIXED" | "DAILY") || "FIXED",
      maxSpins: condition.maxSpins || 0,
      maxSpinsPerDay: condition.maxSpinsPerDay,
      minBalanceRequired: condition.minBalanceRequired,
      zeroBalanceCanSpin: condition.zeroBalanceCanSpin,
      freeSpinEnabled: condition.freeSpinEnabled,
      winCooldownMinutes: condition.winCooldownMinutes,
      isActive: condition.isActive,
    });
    setStandaloneError(null);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!editingCondition) return;
    try {
      const response = await fetch("/api/admin/conditions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editingCondition.id, ...formData }),
        credentials: "include",
      });
      const resData = await response.json().catch(() => ({}));
      if (response.ok) {
        setDialogOpen(false);
        mutate();
      } else {
        setStandaloneError(resData.error || "Failed to update condition");
      }
    } catch (error) {
      console.error("Failed to save condition:", error);
      setStandaloneError("Network error — please try again");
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

  const handleDeleteStandalone = async (condition: SpinCondition) => {
    if (!confirm(`Delete standalone condition "${condition.name}"?`)) return;
    const res = await fetch(`/api/admin/conditions?id=${condition.id}`, { method: "DELETE", credentials: "include" });
    if (res.ok) mutate();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(109,65,215,0.28)]">
          <Settings className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-[22px] font-bold text-[#212529]">Conditions</h1>
          <p className="text-[14px] text-[#6B7280] mt-0.5">
            Each game&apos;s own conditions and limits — select a game tab to edit
          </p>
        </div>
      </div>

      {/* ===== Game conditions editor ===== */}
      <div className="bg-white rounded-xl border border-[#EAEBF1] overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-[#EAEBF1] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Gamepad2 className="w-4 h-4 text-[#6D41D7] flex-shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-[#495057]">
                {selectedGame ? selectedGame.title : "Game conditions"}
              </h2>
              <p className="text-[12px] text-[#6B7280]">
                {selectedGame
                  ? ownCondition
                    ? `${selectedGame.team} • own rules — edits affect only this game`
                    : `${selectedGame.team} • no own conditions — using the default`
                  : "Select a game"}
              </p>
            </div>
          </div>
          {selectedGame && ownCondition && !draftEqualsSaved && (
            <span className="flex items-center gap-1.5 text-[12px] text-[#92400E] bg-[#FEF3C7] px-2.5 py-1 rounded-full flex-shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
              Unsaved changes
            </span>
          )}
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-0 flex items-center gap-1 flex-wrap">
          {gamePromotions.map((g) => {
            const active = rulesTab === g.id;
            return (
              <button
                key={g.id}
                onClick={() => selectRulesTab(g.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg text-[12.5px] font-medium transition-all border-b-2 ${
                  active
                    ? "bg-[#FAFAFE] border-[#6D41D7] text-[#6D41D7]"
                    : "border-transparent text-[#6B7280] hover:text-[#495057] hover:bg-[#F8F9FA]"
                }`}
              >
                {g.title}
                <span
                  className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                  style={{
                    background: `${TEAM_COLORS[g.team] || "#6B7280"}14`,
                    color: TEAM_COLORS[g.team] || "#8A8FA3",
                  }}
                >
                  {g.team}
                </span>
              </button>
            );
          })}
        </div>

        {/* Editor body */}
        <div className="p-5 bg-[#FAFAFE] border-t border-[#EAEBF1]">
          {rulesError && (
            <div className="mb-4 p-3 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E]">
              {rulesError}
            </div>
          )}

          {isLoading || !selectedGame ? (
            <div className="py-6 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
            </div>
          ) : !ownCondition ? (
            // Only shown for real legacy games without a dedicated row — data
            // has been confirmed loaded at this point (never a race)
            <div className="py-4 flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-[#F4F5F7] flex items-center justify-center mb-3">
                <Layers className="w-5 h-5 text-[#B9BDCB]" />
              </div>
              <p className="text-[13px] font-semibold text-[#495057]">No own conditions yet</p>
              <p className="text-[12px] text-[#8A8FA3] mt-1 max-w-md">
                This game is playing the default conditions. Create its own rule set — then this team&apos;s
                limits never affect another game.
              </p>
              <Button
                onClick={handleCreateRules}
                disabled={isCreatingRules}
                className="mt-4 h-10 rounded-lg text-white font-medium transition-all hover:opacity-90 disabled:opacity-50"
                style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
              >
                {isCreatingRules ? "Creating..." : "Create Rules"}
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {/* Type segmented control */}
                <div>
                  <label className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">Type</label>
                  <div className="mt-1.5 flex bg-[#F4F5F7] rounded-lg p-1">
                    {(["FIXED", "DAILY"] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setRulesDraft({ ...rulesDraft, spinType: t })}
                        className={`flex-1 px-2 py-1.5 rounded-md text-[12px] font-semibold transition-all ${
                          rulesDraft.spinType === t ? "bg-white text-[#6D41D7] shadow-sm" : "text-[#6B7280] hover:text-[#495057]"
                        }`}
                      >
                        {t === "FIXED" ? "Fixed" : "Daily"}
                      </button>
                    ))}
                  </div>
                </div>
                {rulesDraft.spinType === "FIXED" ? (
                  <div>
                    <label className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">Total spins</label>
                    <Input type="number" min="0" value={rulesDraft.maxSpins} onChange={(e) => setRulesDraft({ ...rulesDraft, maxSpins: parseInt(e.target.value) || 0 })} className="mt-1.5 h-10 rounded-lg" />
                  </div>
                ) : (
                  <div>
                    <label className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">Spins per day</label>
                    <Input type="number" min="0" value={rulesDraft.maxSpinsPerDay} onChange={(e) => setRulesDraft({ ...rulesDraft, maxSpinsPerDay: parseInt(e.target.value) || 0 })} className="mt-1.5 h-10 rounded-lg" />
                  </div>
                )}
                <div>
                  <label className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">Min balance ($)</label>
                  <Input type="number" step="0.01" value={rulesDraft.minBalanceRequired} onChange={(e) => setRulesDraft({ ...rulesDraft, minBalanceRequired: parseFloat(e.target.value) || 0 })} className="mt-1.5 h-10 rounded-lg" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-[#6B7280] uppercase tracking-wide">Win cooldown (min)</label>
                  <Input type="number" min="0" value={rulesDraft.winCooldownMinutes} onChange={(e) => setRulesDraft({ ...rulesDraft, winCooldownMinutes: parseInt(e.target.value) || 0 })} className="mt-1.5 h-10 rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                <ToggleRow
                  label="Zero balance can spin"
                  hint="Players with a $0 balance can still spin"
                  checked={rulesDraft.zeroBalanceCanSpin}
                  onChange={(v) => setRulesDraft({ ...rulesDraft, zeroBalanceCanSpin: v })}
                />
                <ToggleRow
                  label="Free spin enabled"
                  hint="Winning a Free Spin adds another spin"
                  checked={rulesDraft.freeSpinEnabled}
                  onChange={(v) => setRulesDraft({ ...rulesDraft, freeSpinEnabled: v })}
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-4">
                <Button
                  variant="outline"
                  onClick={() => { loadIntoDraft(ownCondition); setRulesError(null); }}
                  disabled={isSavingRules || draftEqualsSaved}
                  className="h-10 rounded-lg border-[#E5E7EF] hover:bg-[#F3F4F8] disabled:opacity-50"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSaveRules}
                  disabled={isSavingRules || draftEqualsSaved}
                  className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90 disabled:opacity-50"
                  style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
                >
                  {isSavingRules ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ===== Game conditions summary cards ===== */}
      {ownedConditions.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h2 className="text-[13.5px] font-semibold text-[#495057]">Game conditions overview</h2>
            <span className="text-[11.5px] text-[#8A8FA3]">read-only — edit via the tabs above</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {ownedConditions.map((c) => {
              const meta = TEAM_COLORS[c.owner?.team || ""] || "#6B7280";
              const active = c.id === ownCondition?.id;
              return (
                <button
                  key={c.id}
                  onClick={() => c.owner && selectRulesTab(c.owner.id)}
                  className={`text-left bg-white rounded-xl border p-4 shadow-sm transition-all hover:shadow-md ${
                    active ? "border-[#6D41D7] ring-2 ring-[#6D41D7]/15" : "border-[#EAEBF1] hover:border-[#E0D5FB]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: `${meta}0F`, border: `1px solid ${meta}26` }}>
                        <Atom className="w-4 h-4" style={{ color: meta }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#212529] truncate">{c.name}</p>
                        <p className="text-[10.5px] text-[#8A8FA3] truncate">{c.owner?.title}</p>
                      </div>
                    </div>
                    <PencilLine className="w-3.5 h-3.5 text-[#B9BDCB] flex-shrink-0" />
                  </div>
                  <div className="mt-3 flex items-center flex-wrap gap-1.5">
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full font-semibold" style={{ background: `${meta}12`, color: meta }}>
                      {c.spinType === "FIXED" ? `Fixed ${c.maxSpins}` : `Daily ${c.maxSpinsPerDay}`}
                    </span>
                    {c.minBalanceRequired > 0 && <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F5F6FA] text-[#5A6072]">Min ${c.minBalanceRequired}</span>}
                    {c.winCooldownMinutes > 0 && <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F5F6FA] text-[#5A6072]">Cooldown {c.winCooldownMinutes}m</span>}
                    <BooleanChip on={c.freeSpinEnabled} label="Free spin" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ===== Standalone (deposit flow) ===== */}
      {standaloneConditions.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h2 className="text-[13.5px] font-semibold text-[#495057]">Standalone (deposit flow)</h2>
            <span className="text-[11.5px] text-[#8A8FA3]">legacy templates used when depositing spins to accounts</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {standaloneConditions.map((c) => (
              <div key={c.id} className="group bg-white rounded-xl border border-[#EAEBF1] p-4 shadow-sm hover:shadow-md transition-all">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#212529] truncate">{c.name}</p>
                    <p className="text-[10.5px] text-[#8A8FA3] mt-0.5">
                      {c.spinType === "FIXED" ? "Fixed Spins" : "Daily Spins"}
                    </p>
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
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <div className="rounded-lg bg-[#FAFBFD] border border-[#F1F2F6] px-2.5 py-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">{c.spinType === "FIXED" ? "Total Spins" : "Per Day"}</p>
                    <p className="text-[14px] font-bold text-[#212529] tabular-nums leading-tight">{c.spinType === "FIXED" ? c.maxSpins : c.maxSpinsPerDay}</p>
                  </div>
                  <div className="rounded-lg bg-[#FAFBFD] border border-[#F1F2F6] px-2.5 py-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-[#8A8FA3]">Min Balance</p>
                    <p className="text-[14px] font-bold text-[#212529] tabular-nums leading-tight">${c.minBalanceRequired}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-[#F1F2F6]">
                  <div className="flex items-center gap-1.5">
                    <BooleanChip on={c.freeSpinEnabled} label="Free spin" />
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button onClick={() => handleToggleActive(c)} className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors" title={c.isActive ? "Deactivate" : "Activate"}>
                      {c.isActive ? <ToggleRight className="w-5 h-5 text-green-600" /> : <ToggleLeft className="w-5 h-5 text-slate-400" />}
                    </button>
                    <button onClick={() => handleOpenDialog(c)} className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors" title="Edit">
                      <Edit className="w-4 h-4 text-[#5A6072]" />
                    </button>
                    <button onClick={() => handleDeleteStandalone(c)} className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors" title="Delete">
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Standalone edit dialog (edit-only) */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Condition</DialogTitle>
            <p className="text-[12px] text-[#8A8FA3] mt-0.5">Standalone template for the deposit flow</p>
          </DialogHeader>

          <div className="space-y-4">
            {standaloneError && (
              <div className="p-3 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E]">{standaloneError}</div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="h-10 rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Type</label>
                <Select value={formData.spinType} onValueChange={(value) => setFormData({ ...formData, spinType: (value || "FIXED") as "FIXED" | "DAILY" })}>
                  <SelectTrigger className="h-10 rounded-lg"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FIXED">Fixed Spins</SelectItem>
                    <SelectItem value="DAILY">Daily Spins</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">{formData.spinType === "FIXED" ? "Total Spins" : "Spins Per Day"}</label>
                <Input
                  type="number"
                  min={0}
                  value={formData.spinType === "FIXED" ? formData.maxSpins : formData.maxSpinsPerDay}
                  onChange={(e) => {
                    const val = parseInt(e.target.value) || 0;
                    if (formData.spinType === "FIXED") setFormData({ ...formData, maxSpins: val });
                    else setFormData({ ...formData, maxSpinsPerDay: val });
                  }}
                  className="h-10 rounded-lg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Min Balance ($)</label>
                <Input type="number" step="0.01" value={formData.minBalanceRequired} onChange={(e) => setFormData({ ...formData, minBalanceRequired: parseFloat(e.target.value) || 0 })} className="h-10 rounded-lg" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Win Cooldown (min)</label>
                <Input type="number" min={0} value={formData.winCooldownMinutes} onChange={(e) => setFormData({ ...formData, winCooldownMinutes: parseInt(e.target.value) || 0 })} className="h-10 rounded-lg" />
              </div>
            </div>
            <div className="space-y-2.5">
              <ToggleRow label="Zero balance can spin" hint="Spin allowed at $0 balance" checked={formData.zeroBalanceCanSpin} onChange={(v) => setFormData({ ...formData, zeroBalanceCanSpin: v })} />
              <ToggleRow label="Free spin enabled" hint="Free Spin prizes add spins" checked={formData.freeSpinEnabled} onChange={(v) => setFormData({ ...formData, freeSpinEnabled: v })} />
              <ToggleRow label="Active" hint="Visible/usable as a deposit condition" checked={formData.isActive} onChange={(v) => setFormData({ ...formData, isActive: v })} />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} className="h-10 rounded-lg border-[#E2E8F0]">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90"
              style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
            >
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
