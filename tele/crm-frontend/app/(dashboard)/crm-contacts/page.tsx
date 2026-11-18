"use client";

import { useState, useEffect } from "react";
import {
  Contact2,
  Search,
  Filter,
  Download,
  Loader2,
  MessageSquare,
  Phone,
  RefreshCw,
  User,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import {
  telegramApi,
  TelegramAccount,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

interface TelegramContact {
  telegram_user_id: number;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  phone: string | null;
  is_bot: boolean;
  is_verified: boolean;
  is_premium: boolean;
  dialog_title: string | null;
}

export default function ContactsPage() {
  const { toast } = useToast();
  const [contacts, setContacts] = useState<TelegramContact[]>([]);
  const [accounts, setAccounts] = useState<TelegramAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [hasPhoneFilter, setHasPhoneFilter] = useState<string>("all");

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const response = await telegramApi.listAccounts(1, 100);
      const activeAccounts = (response.data.items || []).filter(
        (acc: TelegramAccount) => acc.status === "active"
      );
      setAccounts(activeAccounts);
      if (activeAccounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(activeAccounts[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch accounts:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchContacts = async () => {
    if (!selectedAccountId) return;

    setLoadingContacts(true);
    try {
      const response = await telegramApi.getContacts(selectedAccountId);
      if (response.data.success) {
        setContacts(response.data.contacts || []);
      } else {
        toast({ title: "Error", description: response.data.message || "Failed to load contacts", variant: "destructive" });
      }
    } catch (error) {
      console.error("Failed to fetch contacts:", error);
      toast({ title: "Error", description: "Failed to load contacts", variant: "destructive" });
    } finally {
      setLoadingContacts(false);
    }
  };

  useEffect(() => {
    if (selectedAccountId) {
      fetchContacts();
    }
  }, [selectedAccountId]);

  const filteredContacts = contacts.filter((contact) => {
    // Search filter
    if (searchTerm) {
      const search = searchTerm.toLowerCase();
      const fullName = `${contact.first_name || ""} ${contact.last_name || ""}`.toLowerCase();
      const matchesSearch =
        fullName.includes(search) ||
        contact.username?.toLowerCase().includes(search) ||
        contact.phone?.includes(search);
      if (!matchesSearch) return false;
    }

    // Phone filter
    if (hasPhoneFilter === "yes" && !contact.phone) return false;
    if (hasPhoneFilter === "no" && contact.phone) return false;

    return true;
  });

  const getInitials = (firstName: string | null, lastName: string | null) => {
    const first = firstName?.charAt(0) || "";
    const last = lastName?.charAt(0) || "";
    return (first + last).toUpperCase() || "?";
  };

  const activeAccounts = accounts.filter((a) => a.status === "active");

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Contacts</h1>
          <p className="text-text-secondary">Your personal Telegram contacts from connected accounts</p>
        </div>
        <Button
          variant="outline"
          onClick={fetchContacts}
          disabled={!selectedAccountId || loadingContacts}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${loadingContacts ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Account Selection */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <label className="text-sm font-medium mb-2 block">Select Telegram Account</label>
              <Select
                value={selectedAccountId}
                onValueChange={setSelectedAccountId}
              >
                <SelectTrigger className="w-[300px]">
                  <SelectValue placeholder="Select an account" />
                </SelectTrigger>
                <SelectContent>
                  {activeAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} (@{account.username || account.phone_masked})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
              <Input
                placeholder="Search by name, username, or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={hasPhoneFilter} onValueChange={setHasPhoneFilter}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Has phone" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="yes">Has Phone</SelectItem>
                <SelectItem value="no">No Phone</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Contacts Table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Contact2 className="h-5 w-5 text-primary" />
            Contacts ({filteredContacts.length})
          </CardTitle>
          <CardDescription>
            {filteredContacts.length} contact{filteredContacts.length !== 1 ? "s" : ""} from Telegram
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!selectedAccountId ? (
            <div className="text-center py-12">
              <Contact2 className="h-12 w-12 text-text-secondary mx-auto mb-4" />
              <h3 className="text-lg font-medium text-text-primary mb-2">No account selected</h3>
              <p className="text-text-secondary">
                Select a Telegram account above to view your contacts.
              </p>
            </div>
          ) : loadingContacts ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : filteredContacts.length === 0 ? (
            <div className="text-center py-12">
              <Contact2 className="h-12 w-12 text-text-secondary mx-auto mb-4" />
              <h3 className="text-lg font-medium text-text-primary mb-2">No contacts found</h3>
              <p className="text-text-secondary">
                {contacts.length === 0
                  ? "Click Refresh to load contacts from your Telegram account."
                  : "Try adjusting your search or filters."}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contact</TableHead>
                  <TableHead>Username</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredContacts.map((contact) => (
                  <TableRow key={contact.telegram_user_id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10">
                          <AvatarFallback className="bg-primary/10 text-primary">
                            {getInitials(contact.first_name, contact.last_name)}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium">
                            {contact.first_name || ""} {contact.last_name || ""}
                          </p>
                          <p className="text-xs text-text-secondary">
                            ID: {contact.telegram_user_id}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {contact.username ? (
                        <span className="text-primary">@{contact.username}</span>
                      ) : (
                        <span className="text-text-secondary">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.phone ? (
                        <div className="flex items-center gap-1">
                          <Phone className="h-4 w-4 text-text-secondary" />
                          {contact.phone}
                        </div>
                      ) : (
                        <span className="text-text-secondary">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.is_bot ? (
                        <Badge variant="outline">Bot</Badge>
                      ) : contact.is_premium ? (
                        <Badge variant="outline">Premium</Badge>
                      ) : contact.is_verified ? (
                        <Badge variant="outline">Verified</Badge>
                      ) : (
                        <Badge variant="outline">User</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
