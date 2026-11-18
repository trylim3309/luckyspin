"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Users,
  Contact2,
  Flame,
  Phone,
  TrendingUp,
  ArrowRight,
  Calendar,
  Clock,
  RefreshCw,
  Loader2,
  UserPlus,
  MessageSquare,
  Lock,
  CircleCheck,
  CircleAlert,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { analyticsApi, leadsApi, groupsApi, telegramApi, Lead, TelegramGroup, TelegramAccount } from "@/lib/api";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const leadPhotoUrl = (tid: number | null) =>
  tid ? `${API_BASE}/api/files/leads/u_${tid}.jpg` : undefined;

interface DashboardStats {
  total_leads: number;
  leads_by_status: Record<string, number>;
  recent_leads: number;
  hot_leads: number;
  leads_with_phone: number;
  conversion_funnel: { new: number; contacted: number; interested: number; customer: number };
  conversion_rates: { contacted_pct: number; interested_pct: number; customer_pct: number };
}

// Local, minimal shapes for the pieces this page needs
type FollowUp = {
  id: string;
  lead_name: string | null;
  scheduled_at: string;
  reason: string;
  status: string;
};

// ---------- KPI tile ----------
function Tile({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
  tone: string;
}) {
  return (
    <Card className="border-border/60 shadow-card transition-shadow hover:shadow-subtle">
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-2">
          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
            <Icon className="h-4.5 w-4.5 h-[18px] w-[18px]" />
          </div>
          <span className="truncate text-xs font-medium uppercase tracking-wider text-text-secondary">
            {label}
          </span>
        </div>
        <p className="mt-3 text-2xl font-bold tabular-nums text-text-primary">{value}</p>
        {sub && <p className="mt-0.5 truncate text-xs text-text-secondary">{sub}</p>}
      </CardContent>
    </Card>
  );
}

// ---------- funnel stage row ----------
function FunnelStage({
  label,
  value,
  pct,
  barTone,
  last,
}: {
  label: string;
  value: number;
  pct: number;
  barTone: string;
  last?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-28 shrink-0 text-right">
        <p className="text-sm font-medium text-text-primary">{label}</p>
        <p className="text-xs text-text-secondary">{pct.toFixed(1)}% of total</p>
      </div>
      <div className="h-8 flex-1 overflow-hidden rounded-lg bg-surface-100">
        <div
          className={`h-full rounded-lg ${barTone} transition-all duration-700`}
          style={{ width: `${Math.max(pct, value > 0 ? 2 : 0)}%` }}
        />
      </div>
      <div className="w-24 shrink-0">
        <p className="text-sm font-semibold tabular-nums text-text-primary">
          {value.toLocaleString()}
        </p>
      </div>
      {!last && <ArrowRight className="h-4 w-4 shrink-0 text-text-secondary/50" />}
    </div>
  );
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
    " · " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
};

const initials = (name: string | null | undefined) =>
  (name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [recent, setRecent] = useState<Lead[]>([]);
  const [groups, setGroups] = useState<TelegramGroup[]>([]);
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError(null);
    try {
      const [statsRes, followRes, leadsRes, groupsRes, accountsRes] = await Promise.allSettled([
        analyticsApi.dashboard(),
        leadsApi.getFollowUps({ upcoming: true }),
        leadsApi.list({ page: 1, page_size: 6 }),
        groupsApi.list(1, 200),
        telegramApi.listAccounts(1, 50),
      ]);
      if (statsRes.status === "fulfilled") setStats(statsRes.value.data);
      if (followRes.status === "fulfilled") setFollowUps(followRes.value.data || []);
      if (leadsRes.status === "fulfilled") setRecent(leadsRes.value.data.items || []);
      if (groupsRes.status === "fulfilled") setGroups(groupsRes.value.data.items || []);
      if (accountsRes.status === "fulfilled") setAccounts(accountsRes.value.data.items || []);
      if (statsRes.status === "rejected") setError("Couldn't load live stats");
    } catch (e: unknown) {
      setError("Couldn't load live stats");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const total = stats?.total_leads ?? 0;
  const funnel = stats?.conversion_funnel;
  const rates = stats?.conversion_rates;
  const phonePct = total > 0 ? ((stats?.leads_with_phone ?? 0) / total) * 100 : 0;

  const topGroups = [...groups]
    .sort((a, b) => (b.imported_count || 0) - (a.imported_count || 0))
    .slice(0, 6);
  const maxImported = Math.max(...topGroups.map((g) => g.imported_count || 0), 1);
  const openGroups = groups.filter((g) => !g.members_hidden).length;
  const lockedGroups = groups.filter((g) => g.members_hidden).length;

  const statusStyle: Record<string, string> = {
    active: "bg-emerald-50 text-emerald-700",
    flood_wait: "bg-amber-50 text-amber-700",
    restricted: "bg-amber-50 text-amber-700",
    logged_out: "bg-surface-200 text-text-secondary",
    error: "bg-red-50 text-red-700",
  };

  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const Skeleton = ({ className }: { className: string }) => (
    <div className={`animate-pulse rounded-lg bg-surface-200 ${className}`} />
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Dashboard</h1>
          <p className="text-text-secondary">{today}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => load(true)}
          disabled={loading || refreshing}
          className="shadow-card"
        >
          {refreshing ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" />
          )}
          Refresh
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-700">
          <CircleAlert className="h-4 w-4" /> {error}
        </div>
      )}

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-[112px]" />)
        ) : (
          <>
            <Tile
              icon={Users}
              label="Total leads"
              value={total.toLocaleString()}
              sub={`${stats?.recent_leads ?? 0} new this week`}
              tone="bg-blue-50 text-blue-600"
            />
            <Tile
              icon={Flame}
              label="Hot leads"
              value={(stats?.hot_leads ?? 0).toLocaleString()}
              sub="score ≥ 70"
              tone="bg-orange-50 text-orange-600"
            />
            <Tile
              icon={Contact2}
              label="Contacted"
              value={`${rates?.contacted_pct ?? 0}%`}
              sub={`${funnel?.contacted.toLocaleString() ?? 0} leads touched`}
              tone="bg-violet-50 text-violet-600"
            />
            <Tile
              icon={Phone}
              label="Phone coverage"
              value={`${phonePct.toFixed(0)}%`}
              sub={`${stats?.leads_with_phone ?? 0} with numbers`}
              tone="bg-cyan-50 text-cyan-600"
            />
            <Tile
              icon={TrendingUp}
              label="Customers"
              value={(funnel?.customer ?? 0).toLocaleString()}
              sub={`${rates?.customer_pct ?? 0}% conversion`}
              tone="bg-emerald-50 text-emerald-600"
            />
          </>
        )}
      </div>

      {/* Funnel */}
      <Card className="border-border/60 shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-5 w-5 text-primary" />
            Lead funnel
          </CardTitle>
          <CardDescription>
            How imported leads progress through outreach, from import to customer
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading || !funnel ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-8" />)}
            </div>
          ) : (
            <>
              <FunnelStage label="New" value={funnel.new} pct={total ? (funnel.new / total) * 100 : 0} barTone="bg-blue-400" />
              <FunnelStage label="Contacted" value={funnel.contacted} pct={total ? (funnel.contacted / total) * 100 : 0} barTone="bg-violet-400" />
              <FunnelStage label="Interested" value={funnel.interested} pct={total ? (funnel.interested / total) * 100 : 0} barTone="bg-amber-400" />
              <FunnelStage label="Customer" value={funnel.customer} pct={total ? (funnel.customer / total) * 100 : 0} barTone="bg-emerald-400" last />
              <p className="pt-1 text-xs text-text-secondary">
                {rates?.interested_pct ?? 0}% of all imported leads show interest ·{" "}
                {rates?.customer_pct ?? 0}% become customers
              </p>
            </>
          )}
        </CardContent>
      </Card>

      {/* Follow-ups + recent imports */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="border-border/60 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calendar className="h-5 w-5 text-primary" />
              Upcoming follow-ups
            </CardTitle>
            <CardDescription>Next tasks scheduled by the team</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)
            ) : followUps.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-text-secondary">
                Nothing scheduled — follow-ups you plan appear here.
              </div>
            ) : (
              followUps.slice(0, 6).map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2.5 transition-colors hover:bg-surface-50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
                      {initials(f.lead_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {f.lead_name || "Lead"}
                      </p>
                      <p className="truncate text-xs text-text-secondary">{f.reason}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-xs text-text-secondary">
                    <Clock className="h-3 w-3" />
                    {fmtDate(f.scheduled_at)}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-5 w-5 text-primary" />
              Latest imported leads
            </CardTitle>
            <CardDescription>Newest additions to the database</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14" />)
            ) : recent.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-text-secondary">
                No leads yet — import members from a source group to begin.
              </div>
            ) : (
              recent.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2.5 transition-colors hover:bg-surface-50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarImage src={leadPhotoUrl(l.telegram_user_id)} alt="" />
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                        {initials(`${l.first_name || ""} ${l.last_name || ""}`.trim())}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">
                        {`${l.first_name || ""} ${l.last_name || ""}`.trim() || "Unknown"}
                      </p>
                      <p className="truncate text-xs text-text-secondary">
                        {l.username ? `@${l.username}` : fmtDate(l.created_at)}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-surface-100 px-2 py-0.5 text-xs text-text-secondary">
                    {fmtDate(l.created_at).split(" · ")[0]}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Source groups + accounts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="border-border/60 shadow-card">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="h-5 w-5 text-primary" />
                Top source groups
              </CardTitle>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                  <CircleCheck className="h-3 w-3" /> {openGroups} open
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">
                  <Lock className="h-3 w-3" /> {lockedGroups} locked
                </span>
              </div>
            </div>
            <CardDescription>Ranked by members imported into the CRM</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10" />)
            ) : topGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-text-secondary">
                No source groups yet.
              </div>
            ) : (
              topGroups.map((g) => (
                <div key={g.id} className="flex items-center gap-3">
                  <div className="w-40 shrink-0">
                    <p className="truncate text-sm font-medium text-text-primary" title={g.name}>
                      {g.name}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {g.member_count ? `${(g.member_count || 0).toLocaleString()} members` : "count unknown"}
                    </p>
                  </div>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-100">
                    <div
                      className={`h-full rounded-full ${g.members_hidden ? "bg-amber-400" : "bg-primary"}`}
                      style={{ width: `${Math.round(((g.imported_count || 0) / maxImported) * 100)}%` }}
                    />
                  </div>
                  <p className="w-16 shrink-0 text-right text-sm font-semibold tabular-nums text-text-primary">
                    {(g.imported_count || 0).toLocaleString()}
                  </p>
                  {g.members_hidden && (
                    <span
                      className="shrink-0 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-700"
                      title="Member list hidden"
                    >
                      <Lock className="h-3 w-3" />
                    </span>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Contact2 className="h-5 w-5 text-primary" />
              Telegram accounts
            </CardTitle>
            <CardDescription>Connection health of the working accounts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? (
              Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-14" />)
            ) : accounts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-text-secondary">
                No Telegram accounts connected.
              </div>
            ) : (
              accounts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                        {initials(a.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-text-primary">{a.name}</p>
                      {a.status_message && (
                        <p className="truncate text-xs text-text-secondary">{a.status_message}</p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium capitalize ${statusStyle[a.status] || "bg-surface-200 text-text-secondary"}`}
                  >
                    {a.status.replace("_", " ")}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
