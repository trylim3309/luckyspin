"use client";

import { useState, useEffect } from "react";
import {
  UserCircle,
  Plus,
  Phone,
  User,
  Clock,
  CheckCircle,
  XCircle,
  AlertTriangle,
  MoreVertical,
  Trash2,
  LogOut,
  RefreshCw,
  Loader2,
  Shield,
  Building,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { telegramApi, TelegramAccount } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

export default function TelegramAccountsPage() {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showConnectDialog, setShowConnectDialog] = useState<string | null>(null);
  const [showVerifyDialog, setShowVerifyDialog] = useState<string | null>(null);
  const [showLogoutDialog, setShowLogoutDialog] = useState<string | null>(null);

  // Form states
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountPhone, setNewAccountPhone] = useState("");
  const [connectPhone, setConnectPhone] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyPassword, setVerifyPassword] = useState("");
  const [requires2FA, setRequires2FA] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      setAccounts(response.data.items || []);
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await telegramApi.createAccount({
        name: newAccountName,
        phone_number: newAccountPhone,
      });
      setShowAddDialog(false);
      setNewAccountName("");
      setNewAccountPhone("");
      fetchAccounts();
    } catch (error) {
      console.error("Failed to create account:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendCode = async (accountId: string) => {
    setSubmitting(true);
    setStatusMessage("Sending verification code...");
    try {
      const response = await telegramApi.sendCode(accountId);
      setStatusMessage(response.data.message);
      if (response.data.success) {
        setShowConnectDialog(null);
        setShowVerifyDialog(accountId);
      }
    } catch (error: any) {
      setStatusMessage(error.response?.data?.detail || "Failed to send code");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (accountId: string) => {
    setSubmitting(true);
    try {
      const response = await telegramApi.verifyCode(accountId, {
        code: verifyCode,
        password: requires2FA ? verifyPassword : undefined,
      });
      if (response.data.success) {
        setShowVerifyDialog(null);
        setVerifyCode("");
        setVerifyPassword("");
        setRequires2FA(false);
        fetchAccounts();
      } else if (response.data.requires_2fa) {
        setRequires2FA(true);
      }
    } catch (error: any) {
      console.error("Verification failed:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async (accountId: string) => {
    setSubmitting(true);
    try {
      await telegramApi.logout(accountId);
      setShowLogoutDialog(null);
      fetchAccounts();
    } catch (error) {
      console.error("Logout failed:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const testConnection = async (accountId: string) => {
    try {
      const response = await telegramApi.testConnection(accountId);
      if (response.data.success) {
        toast({
          title: "Connection OK",
          description: response.data.message
        });
      } else {
        toast({
          title: "Connection Failed",
          description: response.data.message,
          variant: "destructive"
        });
      }
      fetchAccounts();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.detail || "Failed to test connection",
        variant: "destructive"
      });
    }
  };

  const handleDelete = async (accountId: string) => {
    if (!confirm("Are you sure you want to delete this account?")) return;
    try {
      await telegramApi.deleteAccount(accountId);
      fetchAccounts();
    } catch (error) {
      console.error("Delete failed:", error);
    }
  };

  const toggleCanManageGroups = async (account: TelegramAccount) => {
    try {
      await telegramApi.updateAccount(account.id, {
        can_manage_groups: !account.can_manage_groups
      });
      fetchAccounts();
      toast({
        title: "Updated",
        description: `${account.name} ${!account.can_manage_groups ? "can now" : "can no longer"} manage groups`
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.response?.data?.detail || "Failed to update account",
        variant: "destructive"
      });
    }
  };

  const getStatusBadge = (status: TelegramAccount["status"]) => {
    const p: Record<string, { label: string; dot: string; bg: string; text: string }> = {
      active: { label: "Active", dot: "bg-emerald-500", bg: "bg-emerald-50", text: "text-emerald-700" },
      logged_out: { label: "Logged Out", dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-500" },
      restricted: { label: "Restricted", dot: "bg-amber-500", bg: "bg-amber-50", text: "text-amber-700" },
      flood_wait: { label: "Flood Wait", dot: "bg-amber-500", bg: "bg-amber-50", text: "text-amber-700" },
      error: { label: "Error", dot: "bg-red-500", bg: "bg-red-50", text: "text-red-700" },
    };
    const pill = p[status] || { label: status, dot: "bg-gray-300", bg: "bg-gray-50", text: "text-gray-500" };
    return (
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${pill.bg} ${pill.text}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${pill.dot}`} />
        {pill.label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Telegram Accounts</h1>
          <p className="text-text-secondary">Manage your connected Telegram accounts</p>
        </div>

        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Add Account
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Telegram Account</DialogTitle>
              <DialogDescription>
                Enter the details to add a new Telegram account
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateAccount} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Account Name</Label>
                <Input
                  id="name"
                  placeholder="My Business Account"
                  value={newAccountName}
                  onChange={(e) => setNewAccountName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  placeholder="+85512345678"
                  value={newAccountPhone}
                  onChange={(e) => setNewAccountPhone(e.target.value)}
                  required
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setShowAddDialog(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Account"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-50">
                <CheckCircle className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <p className="text-sm text-text-secondary">Active</p>
                <p className="text-xl font-bold">
                  {accounts.filter((a) => a.status === "active").length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gray-50">
                <LogOut className="h-5 w-5 text-gray-400" />
              </div>
              <div>
                <p className="text-sm text-text-secondary">Logged Out</p>
                <p className="text-xl font-bold">
                  {accounts.filter((a) => a.status === "logged_out").length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-50">
                <Clock className="h-5 w-5 text-yellow-500" />
              </div>
              <div>
                <p className="text-sm text-text-secondary">Flood Wait</p>
                <p className="text-xl font-bold">
                  {accounts.filter((a) => a.status === "flood_wait").length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-red-50">
                <XCircle className="h-5 w-5 text-red-500" />
              </div>
              <div>
                <p className="text-sm text-text-secondary">Error</p>
                <p className="text-xl font-bold">
                  {accounts.filter((a) => a.status === "error").length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Accounts Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Accounts</CardTitle>
          <CardDescription>
            {accounts.length} account{accounts.length !== 1 ? "s" : ""} connected
          </CardDescription>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <div className="text-center py-12">
              <UserCircle className="h-12 w-12 text-text-secondary mx-auto mb-4" />
              <h3 className="text-lg font-medium text-text-primary mb-2">No accounts yet</h3>
              <p className="text-text-secondary mb-4">
                Add your first Telegram account to get started
              </p>
              <Button onClick={() => setShowAddDialog(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Add Account
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="h-10 px-4 text-xs font-semibold uppercase tracking-wider text-text-secondary">Account</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Phone</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Status</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Company</TableHead>
                  <TableHead className="h-10 px-3 text-xs font-semibold uppercase tracking-wider text-text-secondary">Last Active</TableHead>
                  <TableHead className="h-10 w-[70px] pr-4"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell className="py-2.5 pl-4">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                            {account.name.charAt(0).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-text-primary">
                            {account.name}
                            {account.username && (
                              <a
                                href={`https://t.me/${account.username}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="ml-2 truncate text-xs font-normal text-primary hover:underline"
                              >
                                @{account.username}
                              </a>
                            )}
                          </p>
                          <p className="text-xs text-text-secondary">
                            ID: {account.telegram_user_id || "N/A"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="flex items-center gap-2 whitespace-nowrap tabular-nums">
                        <Phone className="h-3.5 w-3.5 text-text-secondary" />
                        {account.phone_masked}
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div>
                        {getStatusBadge(account.status)}
                        {account.status_message && (
                          <p className="mt-1 max-w-[220px] truncate text-xs text-text-secondary">
                            {account.status_message}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => toggleCanManageGroups(account)}
                          title={account.can_manage_groups ? "This account can add members to company groups" : "Personal use — enable to add members to company groups"}
                          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${account.can_manage_groups ? 'bg-emerald-500' : 'bg-gray-300'}`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${account.can_manage_groups ? 'translate-x-5' : 'translate-x-0.5'}`}
                          />
                        </button>
                        <span className={`text-xs font-medium ${account.can_manage_groups ? 'text-emerald-600' : 'text-gray-500'}`}>
                          {account.can_manage_groups ? 'Company' : 'Personal'}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2.5">
                      {account.last_active_at ? (
                        <span className="whitespace-nowrap text-xs text-text-primary">
                          {new Date(account.last_active_at).toLocaleDateString("en-GB", {
                            day: "numeric",
                            month: "short",
                            year: "2-digit",
                          })}
                        </span>
                      ) : (
                        <span className="text-xs text-text-secondary/60">Never</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2.5 pr-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {account.status !== "active" ? (
                            <DropdownMenuItem onClick={() => setShowConnectDialog(account.id)}>
                              <RefreshCw className="h-4 w-4 mr-2" />
                              Connect
                            </DropdownMenuItem>
                          ) : (
                            <>
                              <DropdownMenuItem onClick={() => testConnection(account.id)}>
                                <RefreshCw className="h-4 w-4 mr-2" />
                                Test Connection
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setShowLogoutDialog(account.id)}>
                                <LogOut className="h-4 w-4 mr-2" />
                                Logout
                              </DropdownMenuItem>
                            </>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(account.id)}
                            className="text-red-600"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Connect Dialog */}
      <Dialog open={!!showConnectDialog} onOpenChange={() => setShowConnectDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connect Telegram Account</DialogTitle>
            <DialogDescription>
              We&apos;ll send a verification code to your Telegram
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {statusMessage && (
              <div className="p-3 rounded-lg bg-blue-50 text-blue-700 text-sm">
                {statusMessage}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowConnectDialog(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => showConnectDialog && handleSendCode(showConnectDialog)}
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Send Code
                  </>
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Verify Code Dialog */}
      <Dialog open={!!showVerifyDialog} onOpenChange={() => setShowVerifyDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Enter Verification Code</DialogTitle>
            <DialogDescription>
              Enter the code sent to your Telegram
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              showVerifyDialog && handleVerifyCode(showVerifyDialog);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="code">Verification Code</Label>
              <Input
                id="code"
                placeholder="12345"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value)}
                required
              />
            </div>
            {requires2FA && (
              <div className="space-y-2">
                <Label htmlFor="password">2FA Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Enter your 2FA password"
                  value={verifyPassword}
                  onChange={(e) => setVerifyPassword(e.target.value)}
                />
              </div>
            )}
            {statusMessage && (
              <div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">
                {statusMessage}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowVerifyDialog(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Verifying...
                  </>
                ) : (
                  "Verify"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Logout Confirmation Dialog */}
      <Dialog open={!!showLogoutDialog} onOpenChange={() => setShowLogoutDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Logout from Telegram</DialogTitle>
            <DialogDescription>
              Are you sure you want to logout from this Telegram account?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLogoutDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => showLogoutDialog && handleLogout(showLogoutDialog)}
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Logging out...
                </>
              ) : (
                "Logout"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
