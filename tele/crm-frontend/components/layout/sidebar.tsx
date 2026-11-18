"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Megaphone,
  Users,
  UserCircle,
  MessageSquare,
  Compass,
  Group,
  Contact2,
  Calendar,
  ListTodo,
  BarChart3,
  UserCog,
  FileText,
  Settings,
  Send,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { authApi } from "@/lib/api";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Leads", href: "/leads", icon: Users },
  { name: "Telegram Accounts", href: "/telegram-accounts", icon: UserCircle, roles: ["admin"] },
  { name: "Source Groups", href: "/source-groups", icon: MessageSquare },
  { name: "Find Groups", href: "/find-groups", icon: Compass },
  { name: "Company Groups", href: "/company-groups", icon: Group },
  { name: "Promotions", href: "/promotions", icon: Megaphone },
  { name: "Contacts", href: "/crm-contacts", icon: Contact2 },
  { name: "Follow-Ups", href: "/follow-ups", icon: Calendar },
  { name: "Jobs", href: "/jobs", icon: ListTodo },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
  { name: "Staff", href: "/staff", icon: UserCog, roles: ["admin"] },
  { name: "Teams", href: "/teams", icon: Group, roles: ["admin"] },
  { name: "Activity Logs", href: "/activity-logs", icon: FileText, roles: ["admin"] },
  { name: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    authApi
      .me()
      .then((r) => setRole(r.data.role))
      .catch(() => {});
  }, []);

  return (
    <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r border-border bg-white">
      {/* Logo */}
      <div className="flex h-16 items-center border-b border-border px-6">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
            <Send className="h-4 w-4 text-white" />
          </div>
          <span className="text-lg font-semibold text-text-primary">
            TELE CRM
          </span>
        </div>
      </div>

      {/* Navigation */}
      <nav className="space-y-1 px-3 py-4">
        {navigation
          .filter((item) => !item.roles || (role && item.roles.includes(role)))
          .map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-text-secondary hover:bg-surface-100 hover:text-text-primary"
              )}
            >
              <item.icon className="h-5 w-5" />
              <span className="flex-1">{item.name}</span>
              {isActive && (
                <ChevronRight className="h-4 w-4" />
              )}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
