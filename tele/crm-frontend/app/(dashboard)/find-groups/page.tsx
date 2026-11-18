"use client";

import { useState, useEffect } from "react";
import {
  Compass,
  Search,
  Loader2,
  Users,
  ExternalLink,
  UserPlus,
  CircleCheck,
  History,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { groupsApi, telegramApi, TelegramAccount } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

type FoundGroup = {
  telegram_group_id: number;
  name: string;
  username: string;
  type: string;
  member_count: number | null;
  matched_keyword: string;
  matched_term?: string;
  country?: string | null;
  already_known: boolean;
};

const EXAMPLE_KEYWORDS = [
  "gaming",
  "sport",
  "football",
  "casino",
  "slot",
  "khmer casino",
  "betting",
  "lottery",
];

export default function FindGroupsPage() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [keywordsText, setKeywordsText] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<FoundGroup[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [joinedIds, setJoinedIds] = useState<Set<number>>(new Set());
  const [joiningId, setJoiningId] = useState<number | null>(null);
  // One simple toggle in the results: show everything or only brand-new
  // groups (the ones the system doesn't have yet).
  const [newOnly, setNewOnly] = useState(false);
  // Country guess filter: keep only groups whose name is Khmer-script or
  // Khmer/Cambodia-marked (Telegram exposes no real geo data pre-join).
  const [khOnly, setKhOnly] = useState(false);

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const active = (response.data.items || []).filter(
        (a: TelegramAccount) => a.status === "active"
      );
      setAccounts(active);
      if (active.length > 0) setSelectedAccountId(active[0].id);
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    }
  };

  const handleSearch = async () => {
    const keywords = keywordsText
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    if (!keywords.length || !selectedAccountId) return;

    setSearching(true);
    try {
      const response = await groupsApi.findGroups(selectedAccountId, keywords, 25);
      if (response.data.success) {
        setResults(response.data.groups || []);
        setSearchedOnce(true);
        if (response.data.errors?.length) {
          toast({
            title: "Some searches failed",
            description: response.data.errors.slice(0, 2).join(" · "),
            variant: "destructive",
          });
        }
      } else {
        toast({
          title: "Search failed",
          description: response.data.message || "Try again",
          variant: "destructive",
        });
      }
    } catch (error: any) {
      toast({
        title: "Search failed",
        description: error.response?.data?.detail || error.message,
        variant: "destructive",
      });
    } finally {
      setSearching(false);
    }
  };

  // Chip click appends the topic to the search box, like before.
  const handlePick = (kw: string) => {
    setKeywordsText((prevInput) => {
      const parts = prevInput.split(",").map((s) => s.trim()).filter(Boolean);
      if (!parts.includes(kw)) return prevInput ? `${prevInput}, ${kw}` : kw;
      return prevInput;
    });
  };

  const handleJoin = async (group: FoundGroup) => {
    setJoiningId(group.telegram_group_id);
    try {
      const response = await groupsApi.joinByUsername(
        selectedAccountId,
        group.username
      );
      if (response.data.success) {
        setJoinedIds((prev) => new Set(prev).add(group.telegram_group_id));
        toast({
          title: "Joined 🎉",
          description: `${group.name} — it now appears in your Source Groups.`,
        });
      } else {
        toast({
          title: response.data.message || "Could not join",
          description: response.data.message?.toLowerCase().includes("already")
            ? "Your account is already a member."
            : undefined,
          variant: response.data.message?.toLowerCase().includes("already")
            ? "default"
            : "destructive",
        });
        if (response.data.message?.toLowerCase().includes("already")) {
          setJoinedIds((prev) => new Set(prev).add(group.telegram_group_id));
        }
      }
    } catch (error: any) {
      toast({
        title: "Join failed",
        description: error.response?.data?.detail || error.message,
        variant: "destructive",
      });
    } finally {
      setJoiningId(null);
    }
  };

  // Everything Telegram found, or just the groups the system hasn't seen,
  // optionally restricted to Khmer-named (Cambodia-guessed) ones
  const visibleResults = results.filter(
    (g) => (!newOnly || !g.already_known) && (!khOnly || g.country === "kh")
  );
  const khCount = results.filter((g) => g.country === "kh").length;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 shadow-card">
          <Compass className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Find Groups</h1>
          <p className="text-text-secondary">
            Discover public Telegram groups by keywords, ranked by member count
          </p>
        </div>
      </div>

      {/* Search form */}
      <Card className="border-border/60 shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Search className="h-5 w-5 text-primary" />
            Target criteria
          </CardTitle>
          <CardDescription>
            Pick an account, type keywords (comma separated) — results show the
            biggest, most relevant public groups. Join them to use as Sources.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
              <SelectTrigger className="w-[240px]">
                <SelectValue placeholder="Search with account" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    <div className="flex items-center gap-2">
                      <span>{account.name}</span>
                      <span className="text-xs text-text-secondary">
                        ({account.username || account.phone_masked})
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative min-w-[220px] flex-1">
              <Compass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="gaming, sport, casino, football..."
                value={keywordsText}
                onChange={(e) => setKeywordsText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-10"
              />
            </div>
            <Button
              onClick={handleSearch}
              disabled={searching || !keywordsText.trim() || !selectedAccountId}
              className="shadow-card transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              {searching ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Search className="h-4 w-4 mr-2" />
              )}
              Find Groups
            </Button>
          </div>
          {/* Topic chips: one click fills the search box */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">Quick picks:</span>
            {EXAMPLE_KEYWORDS.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => handlePick(kw)}
                className="rounded-full border border-border bg-surface-100 px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-primary hover:text-primary"
              >
                {kw}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      <Card className="overflow-hidden border-border/60 shadow-card">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Results ({visibleResults.length})
            </CardTitle>
            <div className="flex items-center gap-2">
              {searchedOnce && khCount > 0 && (
                <button
                  type="button"
                  onClick={() => setKhOnly((v) => !v)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    khOnly
                      ? "bg-primary text-white shadow-card"
                      : "border border-border bg-surface-100 text-text-secondary hover:border-primary hover:text-primary"
                  }`}
                >
                  {khOnly ? "✓ Cambodia only" : `Cambodia (${khCount})`}
                </button>
              )}
              {searchedOnce && results.some((g) => g.already_known) && (
                <button
                  type="button"
                  onClick={() => setNewOnly((v) => !v)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    newOnly
                      ? "bg-primary text-white shadow-card"
                      : "border border-border bg-surface-100 text-text-secondary hover:border-primary hover:text-primary"
                  }`}
                >
                  {newOnly ? "✓ New groups only" : "Show new groups only"}
                </button>
              )}
            </div>
          </div>
          <CardDescription>
            {searchedOnce
              ? "Sorted by member count — join the ones that fit your targets"
              : "Run a search to see matching public groups"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {visibleResults.length === 0 ? (
            <div className="m-2 rounded-xl border border-dashed border-border py-14 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-200">
                <Compass className="h-6 w-6 text-text-secondary" />
              </div>
              <h3 className="mb-1 text-lg font-medium text-text-primary">
                {searchedOnce ? "Nothing new here" : "No results yet"}
              </h3>
              <p className="text-text-secondary">
                {searchedOnce
                  ? "Every group found is already in your system — try different topics."
                  : 'Type your target topics — like "gaming, sport" — and press Find Groups.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-surface-100/60">
                  <TableRow className="hover:bg-transparent border-border/60">
                    <TableHead className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">Group</TableHead>
                    <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Type</TableHead>
                    <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Members</TableHead>
                    <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Matched</TableHead>
                    <TableHead className="h-10 w-[200px] pr-4"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleResults.map((group) => {
                    const joined = joinedIds.has(group.telegram_group_id);
                    return (
                      <TableRow key={group.telegram_group_id} className="border-border/40">
                        <TableCell className="py-3.5 pl-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary text-xs font-semibold ring-1 ring-border/60">
                              {group.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="max-w-[280px] truncate font-medium text-text-primary" title={group.name}>
                                {group.name}
                              </p>
                              <a
                                href={`https://t.me/${group.username}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-block max-w-[280px] truncate text-xs text-primary/90 hover:text-primary"
                              >
                                @{group.username}
                              </a>
                            </div>
                            {group.country === "kh" && (
                              <Badge
                                variant="outline"
                                className="shrink-0 border-amber-200 bg-amber-50 text-xs text-amber-700"
                                title="Group name is in Khmer / Cambodia-marked (guess from the name — real country shows after members are imported)"
                              >
                                KH
                              </Badge>
                            )}
                            {group.already_known && (
                              <Badge
                                variant="outline"
                                className="shrink-0 border-blue-200 bg-blue-50 text-xs text-blue-700"
                                title="This group is already in your Source Groups"
                              >
                                Known
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5">
                          <span className="whitespace-nowrap rounded-full bg-surface-200 px-2.5 py-1 text-xs font-medium text-text-secondary">
                            {group.type === "channel" ? "Channel" : "Group"}
                          </span>
                        </TableCell>
                        <TableCell className="py-3.5">
                          <span className="flex items-center gap-1.5 whitespace-nowrap text-sm font-medium tabular-nums text-text-primary">
                            <Users className="h-3.5 w-3.5 text-text-secondary" />
                            {group.member_count != null
                              ? group.member_count.toLocaleString()
                              : "—"}
                          </span>
                        </TableCell>
                        <TableCell className="py-3.5">
                          <span className="whitespace-nowrap text-xs text-text-secondary">
                            {group.matched_term && group.matched_term !== group.matched_keyword
                              ? `${group.matched_keyword} → ${group.matched_term}`
                              : group.matched_keyword}
                          </span>
                        </TableCell>
                        <TableCell className="py-3.5 pr-4">
                          <div className="flex items-center justify-end gap-1.5">
                            {joined ? (
                              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700">
                                <CircleCheck className="h-3.5 w-3.5" />
                                Joined
                              </span>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => handleJoin(group)}
                                disabled={joiningId === group.telegram_group_id}
                                className="h-8 rounded-full bg-primary-50 px-3 text-xs font-medium text-primary hover:bg-primary-100"
                              >
                                {joiningId === group.telegram_group_id ? (
                                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                                )}
                                Join with account
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0 rounded-full text-text-secondary hover:bg-surface-200 hover:text-text-primary"
                              title="Open in Telegram"
                              onClick={() =>
                                window.open(`https://t.me/${group.username}`, "_blank")
                              }
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {searchedOnce && results.length > 0 && (
            <div className="mt-4 flex items-center gap-2 border-t pt-4 text-xs text-text-secondary">
              <History className="h-3.5 w-3.5" />
              Joined groups are saved to your Source Groups automatically — Load
              Groups there to import their members.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
