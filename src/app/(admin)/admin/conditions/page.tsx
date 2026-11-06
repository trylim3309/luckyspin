"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Atom, Settings, Gamepad2, PencilLine } from "lucide-react";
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

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-2.5 px-3.5 rounded-lg bg-white border border-[#F1F2F6]">
      <div className="min-w-0">
        <p className="text-[12.5px] font-semibold text-[#3D4354]">{label}</p>
        <p className="text-[11px] text-[#8A8FA3]">{hint}</p>
      </div>
      <Switch checked={checked} onCheckedChange={(v) => onChange(v as boolean)} />
    </div>
  );
}

export default function ConditionsPage() {
  const { data, isLoading, mutate } = useSWR<{ conditions: SpinCondition[] }>("/api/admin/conditions", fetcher);
  const { data: promotionsData } = useSWR<{ promotions: GamePromotion[] }>("/api/admin/promotions", fetcher);
  const gamePromotions = (promotionsData?.promotions || []).filter(p => p.gameType);
  const conditions = data?.conditions || [];

  // ===== Per-game conditions editor =====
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

  // Re-sync the draft with saved values whenever tab or data changes.
  // The editor only renders once conditions are actually loaded, so this
  // can never flash a defaults-based form.
  const rulesDataReady = !isLoading;
  useEffect(() => {
    const g = gamePromotions.find(x => x.id === rulesTab);
    if (g && rulesDataReady) loadIntoDraft(conditions.find(c => c.promotionId === g.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesTab, data?.conditions, gamePromotions.length, rulesDataReady]);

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
                    ? `${selectedGame.team} • own conditions — edits affect only this game`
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
            const color = TEAM_COLORS[g.team] || "#6B7280";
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
                  style={{ background: `${color}14`, color }}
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

          {!rulesDataReady || !selectedGame ? (
            <div className="py-6 flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
            </div>
          ) : !ownCondition ? (
            <div className="py-4 flex flex-col items-center text-center">
              <div className="w-12 h-12 rounded-full bg-[#F4F5F7] flex items-center justify-center mb-3">
                <Atom className="w-5 h-5 text-[#B9BDCB]" />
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
                <ToggleRow label="Zero balance can spin" hint="Players with a $0 balance can still spin" checked={rulesDraft.zeroBalanceCanSpin} onChange={(v) => setRulesDraft({ ...rulesDraft, zeroBalanceCanSpin: v })} />
                <ToggleRow label="Free spin enabled" hint="Winning a Free Spin adds another spin" checked={rulesDraft.freeSpinEnabled} onChange={(v) => setRulesDraft({ ...rulesDraft, freeSpinEnabled: v })} />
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

      {/* ===== Conditions of the selected game (summary) ===== */}
      {ownCondition && (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <h2 className="text-[13.5px] font-semibold text-[#495057]">Conditions of &ldquo;{ownCondition.owner?.title}&rdquo;</h2>
            <span className="text-[11.5px] text-[#8A8FA3]">read-only — edit via the tab above</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            <div className="bg-white rounded-xl border border-[#EAEBF1] p-4 shadow-sm hover:shadow-md hover:border-[#E0D5FB] transition-all">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{
                      background: `${TEAM_COLORS[ownCondition.owner?.team || ""] || "#6B7280"}0F`,
                      border: `1px solid ${TEAM_COLORS[ownCondition.owner?.team || ""] || "#6B7280"}26`,
                    }}
                  >
                    <Atom className="w-4 h-4" style={{ color: TEAM_COLORS[ownCondition.owner?.team || ""] || "#6B7280" }} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#212529] truncate">{ownCondition.name}</p>
                    <p className="text-[10.5px] text-[#8A8FA3] truncate">{ownCondition.owner?.title}</p>
                  </div>
                </div>
                <PencilLine className="w-3.5 h-3.5 text-[#B9BDCB] flex-shrink-0" />
              </div>
              <div className="mt-3 flex items-center flex-wrap gap-1.5">
                <span
                  className="text-[10.5px] px-2 py-0.5 rounded-full font-semibold"
                  style={{ background: `${TEAM_COLORS[ownCondition.owner?.team || ""] || "#6B7280"}12`, color: TEAM_COLORS[ownCondition.owner?.team || ""] || "#6B7280" }}
                >
                  {ownCondition.spinType === "FIXED" ? `Fixed ${ownCondition.maxSpins}` : `Daily ${ownCondition.maxSpinsPerDay}`}
                </span>
                {ownCondition.minBalanceRequired > 0 && <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F5F6FA] text-[#5A6072]">Min ${ownCondition.minBalanceRequired}</span>}
                {ownCondition.winCooldownMinutes > 0 && <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F5F6FA] text-[#5A6072]">Cooldown {ownCondition.winCooldownMinutes}m</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
