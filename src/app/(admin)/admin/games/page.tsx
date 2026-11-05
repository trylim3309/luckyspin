"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dices, Plus, Edit, Trash2, Users, Gift, Sparkles, ToggleLeft, ToggleRight, ExternalLink, Gamepad2 } from "lucide-react";
import useSWR from "swr";

interface GamePromotion {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  gameType: string | null;
  slug: string | null;
  spinConditionId: string | null;
  team: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  isClosed: boolean;
  _count?: { prizes: number; spinResults: number; gameAccounts: number };
}

interface SpinConditionOption {
  id: string;
  name: string;
  spinType: string;
  maxSpins: number;
  maxSpinsPerDay: number;
  isActive: boolean;
}

const TEAM_META: Record<string, { color: string }> = {
  KING88: { color: "#9333EA" },
  SKY24: { color: "#3B82F6" },
  B88: { color: "#F97316" },
};

// Playable engines. Slot/Puzzle arrive in later phases.
const GAME_TYPES: { value: string; label: string; icon: string; soon?: boolean }[] = [
  { value: "WHEEL", label: "Lucky Wheel", icon: "🎰" },
  { value: "SLOT", label: "Slot", icon: "🍒", soon: true },
  { value: "PUZZLE", label: "Puzzle", icon: "🧩", soon: true },
];

const GAME_LABEL: Record<string, string> = {
  WHEEL: "Lucky Wheel",
  SLOT: "Slot",
  PUZZLE: "Puzzle",
};

const fetcher = (url: string) => fetch(url, { credentials: "include" }).then((res) => res.json());

export default function GamesAdminPage() {
  const { data, isLoading, mutate } = useSWR<{ promotions: GamePromotion[] }>("/api/admin/promotions", fetcher);
  const { data: conditionsData } = useSWR<{ conditions: SpinConditionOption[] }>("/api/admin/conditions", fetcher);
  const { data: controlsData } = useSWR<{ controls: Array<{ id: string; promotionId: string | null; isActive: boolean }> }>(
    "/api/admin/result-control",
    fetcher
  );
  const hasOwnControl = (gameId: string) =>
    (controlsData?.controls || []).some(c => c.isActive && c.promotionId === gameId);
  const activeConditions = (conditionsData?.conditions || []).filter(c => c.isActive);

  // Classic (global) wheel stats — it is a game too, shown as a special card
  const { data: classicData } = useSWR<{ classicWheel: { prizes: number; spins: number; players: number } }>(
    "/api/admin/classic-wheel",
    fetcher
  );
  const classic = classicData?.classicWheel;

  const games = (data?.promotions || []).filter(p => p.gameType);

  const [filterTeam, setFilterTeam] = useState<string>("all");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GamePromotion | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    gameType: "WHEEL",
    team: "KING88",
    spinConditionId: "" as string,
    startDate: "",
    endDate: "",
    isActive: true,
  });

  const filteredGames = filterTeam === "all" ? games : games.filter(g => g.team === filterTeam);

  const handleOpenDialog = (game?: GamePromotion) => {
    setSaveError(null);
    if (game) {
      setEditingGame(game);
      setFormData({
        title: game.title,
        description: game.description || "",
        gameType: game.gameType || "WHEEL",
        team: game.team,
        spinConditionId: game.spinConditionId || "",
        startDate: game.startDate.split("T")[0],
        endDate: game.endDate.split("T")[0],
        isActive: game.isActive,
      });
    } else {
      setEditingGame(null);
      const today = new Date().toISOString().split("T")[0];
      const in7 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
      setFormData({
        title: "",
        description: "",
        gameType: "WHEEL",
        team: filterTeam !== "all" ? filterTeam : "KING88",
        spinConditionId: "",
        startDate: today,
        endDate: in7,
        isActive: true,
      });
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.title.trim() || !formData.startDate || !formData.endDate) {
      setSaveError("Title, start date, and end date are required");
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = {
        title: formData.title,
        description: formData.description,
        gameType: formData.gameType,
        spinConditionId: formData.spinConditionId || null,
        team: formData.team,
        startDate: formData.startDate,
        endDate: `${formData.endDate}T23:59:59`,
        isActive: formData.isActive,
      };
      const res = await fetch("/api/admin/promotions", {
        method: editingGame ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(editingGame ? { id: editingGame.id, ...payload } : payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        mutate();
        setIsDialogOpen(false);
      } else {
        setSaveError(data.error || "Failed to save game");
      }
    } catch {
      setSaveError("Network error — please try again");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (game: GamePromotion) => {
    await fetch("/api/admin/promotions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: game.id, isActive: !game.isActive }),
    });
    mutate();
  };

  const handleCloseGame = async (game: GamePromotion) => {
    await fetch("/api/admin/promotions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: game.id, isClosed: !game.isClosed }),
    });
    mutate();
  };

  const handleDelete = async (game: GamePromotion) => {
    if (!confirm(`Delete game "${game.title}"? Its prizes return to the global pool.`)) return;
    const res = await fetch(`/api/admin/promotions?id=${game.id}`, { method: "DELETE", credentials: "include" });
    if (res.ok) {
      mutate();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to delete game");
    }
  };

  const gameStatus = (game: GamePromotion) => {
    const now = new Date();
    const s = new Date(game.startDate);
    const e = new Date(game.endDate);
    if (game.isClosed) return { label: "Closed", bg: "#FDF0F0", bd: "#F5D5D5", fg: "#C43E3E" };
    if (!game.isActive) return { label: "Disabled", bg: "#F5F6FA", bd: "#EAEBF1", fg: "#5A6072" };
    if (now < s) return { label: "Upcoming", bg: "#EFF5FE", bd: "#D5E2F5", fg: "#2563EB" };
    if (now > e) return { label: "Expired", bg: "#FEF3C7", bd: "#FDE68A", fg: "#92400E" };
    return { label: "Live", bg: "#EAF7EF", bd: "#C9EDD5", fg: "#15803D" };
  };

  const fmtDate = (d: string) =>
    new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#6D41D7] to-[#8B5CF6] flex items-center justify-center shadow-[0_6px_16px_rgba(109,65,215,0.28)]">
            <Gamepad2 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[22px] font-bold text-[#212529]">Games</h1>
            <p className="text-[14px] text-[#6B7280] mt-0.5">
              Lucky games for each team — create, assign, and manage
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Team filter tabs */}
          <div className="flex items-center bg-[#F4F5F7] rounded-lg p-1">
            {["all", "KING88", "SKY24", "B88"].map((t) => (
              <button
                key={t}
                onClick={() => setFilterTeam(t)}
                className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium transition-all ${
                  filterTeam === t
                    ? "bg-white text-[#6D41D7] shadow-sm"
                    : "text-[#6B7280] hover:text-[#495057]"
                }`}
              >
                {t === "all" ? "All Teams" : t}
              </button>
            ))}
          </div>
          <Button
            onClick={() => handleOpenDialog()}
            className="h-10 rounded-xl text-white font-semibold transition-all shadow-[0_6px_18px_rgba(124,77,241,0.28)] hover:shadow-[0_8px_22px_rgba(124,77,241,0.36)] hover:opacity-95"
            style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Game
          </Button>
        </div>
      </div>

      {/* Game cards */}
      {isLoading ? (
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-11 w-11 border-[3px] border-[#7C4DF1]/25 border-t-[#7C4DF1]" />
        </div>
      ) : filteredGames.length === 0 && !classic ? (
        <div className="bg-white rounded-xl border border-[#EAEBF1] flex flex-col items-center justify-center py-16 text-center shadow-sm">
          <div className="w-16 h-16 rounded-full bg-[#F4F5F7] flex items-center justify-center mb-4">
            <Dices className="w-8 h-8 text-[#E2E8F0]" />
          </div>
          <p className="text-[14px] font-semibold text-[#495057]">No games for {filterTeam === "all" ? "any team" : filterTeam} yet</p>
          <p className="text-[12.5px] text-[#8A8FA3] mt-1">
            Create a lucky game, assign it to a team, and that team's players will get it in their hub
          </p>
          <Button
            onClick={() => handleOpenDialog()}
            className="mt-5 h-10 rounded-xl text-white font-semibold"
            style={{ background: "linear-gradient(135deg, #7C4DF1 0%, #9B7CF6 100%)" }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Game
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {/* Classic (global) wheel — not a promotion row, but it is a game */}
          {classic && (
            <div className="bg-white rounded-xl border border-[#EAEBF1] overflow-hidden shadow-sm hover:shadow-md transition-all">
              <div
                className="h-20 flex items-center justify-between px-5"
                style={{ background: "linear-gradient(135deg, #374151 0%, #6B7280 100%)" }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-3xl">🎰</span>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold text-white truncate">Classic Wheel</p>
                    <p className="text-[11.5px] text-white/70">Shared fallback — all teams</p>
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold flex-shrink-0"
                  style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
                  Live
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[#F1F2F6] border-b border-[#F1F2F6]">
                <div className="px-3 py-3 text-center">
                  <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{classic.prizes}</p>
                  <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Prizes</p>
                </div>
                <div className="px-3 py-3 text-center">
                  <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{classic.spins}</p>
                  <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Spins</p>
                </div>
                <div className="px-3 py-3 text-center">
                  <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{classic.players}</p>
                  <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Players</p>
                </div>
              </div>

              <div className="px-4 py-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider bg-[#F5F6FA] text-[#5A6072] border border-[#EAEBF1]">
                    Global
                  </span>
                  <span className="text-[11px] text-[#8A8FA3]">No end date</span>
                </div>
                <a
                  href="/spin"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 text-[11.5px] text-[#6D41D7] hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  /spin
                </a>
              </div>

              <div className="px-4 py-3 border-t border-[#F1F2F6] flex items-center gap-1.5">
                <Link
                  href="/admin/prizes?pool=global"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
                >
                  <Gift className="w-3.5 h-3.5" />
                  Prizes
                </Link>
                <div className="flex-1" />
                <span className="text-[10.5px] px-2 py-0.5 rounded-full font-medium bg-[#F5F6FA] text-[#5A6072] border border-[#EAEBF1]">
                  Rules: Global spin rules
                </span>
              </div>
            </div>
          )}
          {filteredGames.map((game) => {
            const meta = TEAM_META[game.team] || { color: "#6B7280" };
            const status = gameStatus(game);
            const typeMeta = GAME_TYPES.find(t => t.value === game.gameType);
            return (
              <div
                key={game.id}
                className="bg-white rounded-xl border border-[#EAEBF1] overflow-hidden shadow-sm hover:shadow-md transition-all"
              >
                {/* Game banner strip */}
                <div
                  className="h-20 flex items-center justify-between px-5"
                  style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-3xl">{typeMeta?.icon || "🎲"}</span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-bold text-white truncate">{game.title}</p>
                      <p className="text-[11.5px] text-white/70">{GAME_LABEL[game.gameType || ""] || game.gameType}</p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold flex-shrink-0"
                    style={{ background: "rgba(255,255,255,0.2)", color: "#fff" }}
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: status.fg }} />
                    {status.label}
                  </span>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 divide-x divide-[#F1F2F6] border-b border-[#F1F2F6]">
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.prizes ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Prizes</p>
                  </div>
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.gameAccounts ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Players</p>
                  </div>
                  <div className="px-3 py-3 text-center">
                    <p className="text-[16px] font-bold text-[#212529] tabular-nums leading-tight">{game._count?.spinResults ?? 0}</p>
                    <p className="text-[10px] text-[#8A8FA3] uppercase tracking-wide mt-0.5">Spins</p>
                  </div>
                </div>

                {/* Meta */}
                <div className="px-4 py-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[9.5px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider"
                      style={{ background: `${meta.color}12`, border: `1px solid ${meta.color}2E`, color: meta.color }}
                    >
                      {game.team}
                    </span>
                    <span className="text-[11px] text-[#8A8FA3]">
                      {fmtDate(game.startDate)} – {fmtDate(game.endDate)}
                    </span>
                  </div>

                  {/* Rules summary chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full font-medium bg-[#F5F6FA] text-[#5A6072] border border-[#EAEBF1]">
                      Rules: {(() => {
                        const cond = activeConditions.find(c => c.id === game.spinConditionId);
                        if (!cond) return "Global spin rules";
                        return cond.spinType === "FIXED" ? `Fixed ${cond.maxSpins || "∞"} spins` : `${cond.maxSpinsPerDay}/day`;
                      })()}
                    </span>
                    <span
                      className={`text-[10.5px] px-2 py-0.5 rounded-full font-medium border ${
                        hasOwnControl(game.id)
                          ? "bg-[#F0EAFE] text-[#6D41D7] border-[#DDD0FA]"
                          : "bg-[#F5F6FA] text-[#5A6072] border-[#EAEBF1]"
                      }`}
                    >
                      Control: {hasOwnControl(game.id) ? "Own rule" : "Inherits global"}
                    </span>
                  </div>

                  {game.slug && (
                    <a
                      href={`/promo/${game.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 text-[11.5px] text-[#6D41D7] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      /promo/{game.slug}
                    </a>
                  )}
                </div>

                {/* Quick links + actions */}
                <div className="px-4 py-3 border-t border-[#F1F2F6] flex items-center gap-1.5">
                  <Link
                    href={`/admin/prizes?pool=${game.id}`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    Prizes
                  </Link>
                  <Link
                    href={`/admin/users?team=${game.team}`}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#6B7280] hover:bg-[#F4F5F7] hover:text-[#495057] transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Players
                  </Link>
                  <div className="flex-1" />
                  <button
                    onClick={() => handleToggleActive(game)}
                    className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                    title={game.isActive ? "Disable" : "Enable"}
                  >
                    {game.isActive ? <ToggleRight className="w-5 h-5 text-green-600" /> : <ToggleLeft className="w-5 h-5 text-slate-400" />}
                  </button>
                  <button
                    onClick={() => handleCloseGame(game)}
                    className="p-1.5 hover:bg-[#F3F4F8] rounded-lg transition-colors"
                    title={game.isClosed ? "Reopen" : "Close game"}
                  >
                    <Sparkles className={`w-4 h-4 ${game.isClosed ? "text-green-600" : "text-red-500"}`} />
                  </button>
                  <button onClick={() => handleOpenDialog(game)} className="p-1.5 hover:bg-[#F6F3FE] rounded-lg transition-colors" title="Edit">
                    <Edit className="w-4 h-4 text-[#5A6072]" />
                  </button>
                  <button onClick={() => handleDelete(game)} className="p-1.5 hover:bg-[#FFF0F0] rounded-lg transition-colors" title="Delete">
                    <Trash2 className="w-4 h-4 text-red-500" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Game Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editingGame ? "Edit Game" : "Create New Game"}</DialogTitle>
            <p className="text-[12px] text-[#8A8FA3] mt-0.5">
              A lucky game assigned to one team — that team's players get it in their hub
            </p>
          </DialogHeader>

          <div className="space-y-4">
            {saveError && (
              <div className="p-3 rounded-lg bg-[#FDF0F0] border border-[#F5D5D5] text-[12.5px] text-[#C43E3E]">
                {saveError}
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Game Title *</label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g. Free Spins Friday"
              />
            </div>

            {/* Game type picker */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Game Type</label>
              <div className="grid grid-cols-3 gap-2">
                {GAME_TYPES.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    disabled={t.soon}
                    onClick={() => setFormData({ ...formData, gameType: t.value })}
                    className={`flex flex-col items-center gap-1 px-2 py-3 rounded-xl border text-[12px] font-semibold transition-all ${
                      formData.gameType === t.value
                        ? "border-[#6D41D7] bg-[#6D41D7]/[0.06] text-[#6D41D7] shadow-[0_2px_10px_rgba(109,65,215,0.1)]"
                        : t.soon
                          ? "border-[#EAEBF1] bg-[#FAFAFC] text-[#B9BDCB] cursor-not-allowed"
                          : "border-[#EAEBF1] text-[#6B7280] hover:border-[#C4B5FD] hover:bg-[#FAFAFE]"
                    }`}
                  >
                    <span className="text-xl">{t.icon}</span>
                    {t.label}
                    {t.soon && <span className="text-[9px] font-bold uppercase text-[#B9BDCB]">Soon</span>}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Team *</label>
                <Select value={formData.team} onValueChange={(value) => setFormData({ ...formData, team: value || "KING88" })}>
                  <SelectTrigger className="h-10 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="KING88">KING88</SelectItem>
                    <SelectItem value="SKY24">SKY24</SelectItem>
                    <SelectItem value="B88">B88</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Spin Rules</label>
                <Select
                  value={formData.spinConditionId || "__default"}
                  onValueChange={(value) => setFormData({ ...formData, spinConditionId: value && value !== "__default" ? value : "" })}
                >
                  <SelectTrigger className="h-10 rounded-lg">
                    <SelectValue placeholder="Global rules" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default">Global spin rules</SelectItem>
                    {activeConditions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.spinType === "FIXED" ? `Fixed ${c.maxSpins || "∞"}` : `Daily ${c.maxSpinsPerDay}/day`})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Player-facing description</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Shown to players on their game page"
                rows={2}
                className="w-full px-3 py-2 border border-[#E5E7EF] rounded-lg text-[13px] focus:outline-none focus:ring-2 focus:ring-[#7C4DF1]/15 focus:border-[#7C4DF1] resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-sm font-medium">Start Date *</label>
                <Input type="date" value={formData.startDate} onChange={(e) => setFormData({ ...formData, startDate: e.target.value })} className="h-10 rounded-lg" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">End Date *</label>
                <Input type="date" value={formData.endDate} onChange={(e) => setFormData({ ...formData, endDate: e.target.value })} className="h-10 rounded-lg" />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="game-active"
                checked={formData.isActive}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              />
              <label htmlFor="game-active" className="text-sm font-medium">Active (visible to players immediately)</label>
            </div>

            <div className="p-3 rounded-lg bg-[#F8F9FA] border border-[#F1F2F6]">
              <p className="text-[11.5px] text-[#6B7280] leading-relaxed">
                After creating: assign its <strong>prize pool</strong> on the Prizes page and create
                <strong> player accounts</strong> on the Accounts page — both are one click away on the game card.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)} className="h-10 rounded-lg border-[#E2E8F0]">
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={isSaving}
              className="h-10 rounded-lg text-white font-medium transition-all hover:opacity-90 disabled:opacity-50"
              style={{ background: "linear-gradient(135deg, #6D41D7 0%, #8B5CF6 100%)" }}
            >
              {isSaving ? "Saving..." : editingGame ? "Save Changes" : "Create Game"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
