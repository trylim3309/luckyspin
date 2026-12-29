"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard,
  Gift,
  Settings,
  Volume2,
  Users,
  History,
  ChevronLeft,
  ChevronRight,
  Atom,
  FileText,
  X,
  Tag,
  Handshake,
  UserPlus,
  UserCheck,
  MessageSquare,
  Shield,
  Dices,
  Target,
  ClipboardCheck,
  Network,
  CalendarClock,
  Coins,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";

const adminNavItems = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/prizes", label: "Prizes", icon: Gift },
  { href: "/admin/conditions", label: "Conditions", icon: Settings },
  { href: "/admin/result-control", label: "Result Control", icon: Volume2 },
  { href: "/admin/settings", label: "Settings", icon: Atom },
  { href: "/admin/users", label: "Accounts", icon: FileText },
  { href: "/admin/admin-users", label: "Admin Users", icon: Users },
  { href: "/admin/spin-history", label: "Spin History", icon: History },
];

interface AdminSidebarProps {
  collapsed: boolean;
  hidden: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  onHiddenChange: (hidden: boolean) => void;
  adminLogoUrl?: string | null;
  permissions?: string[];
  role?: string;
}

const permissionMap: Record<string, string[]> = {
  prizes: ["/admin/prizes"],
  conditions: ["/admin/conditions"],
  result_control: ["/admin/result-control"],
  users: ["/admin/users", "/admin/spin-history", "/admin/customers", "/admin/telegram/leads"],
  spin_history: ["/admin/spin-history"],
  promotions: ["/admin/promotions"],
  sale_commission: ["/admin/sale-commissions"],
  team: ["/admin/team"],
  settings: ["/admin/settings", "/admin/admin-users", "/admin/roles", "/admin/games", "/admin/team", "/admin/telegram/contacts"],
  customers: ["/admin/customers/new", "/admin/customers/old"],
  telegram: ["/admin/telegram", "/admin/telegram/leads", "/admin/telegram/contacts"],
  games: ["/admin/games"],
  report_checker: ["/admin/report-checker"],
  sb24: ["/admin/sb24"],
  sb24_api_configurations: ["/admin/sb24/api-configurations"],
  sb24_daily_reports: ["/admin/sb24/daily-reports"],
  sb24_cash_back: ["/admin/sb24/cash-back"],
};

export function AdminSidebar({ collapsed, hidden, onCollapsedChange, onHiddenChange, adminLogoUrl, permissions, role }: AdminSidebarProps) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const [isSmallScreen, setIsSmallScreen] = useState(false);
  const [spinMgmtOpen, setSpinMgmtOpen] = useState(true);
  const [settingOpen, setSettingOpen] = useState(true);
  const [marketingOpen, setMarketingOpen] = useState(true);
  const [customersOpen, setCustomersOpen] = useState(true);
  const [sb24Open, setSb24Open] = useState(true);
  // SB24 auto-expands whenever the user is on one of its pages (derived, so
  // no effect round-trip).
  const sb24EffectiveOpen = pathname.startsWith("/admin/sb24") ? true : sb24Open;

  const navItems: { href: string; label: string; icon: typeof MessageSquare }[] = [
    { href: "/admin/dashboard", label: t("common.dashboard"), icon: LayoutDashboard },
    { href: "/admin/prizes", label: t("common.prizes"), icon: Gift },
    { href: "/admin/conditions", label: t("common.conditions"), icon: Settings },
    { href: "/admin/result-control", label: t("common.resultControl"), icon: Volume2 },
    { href: "/admin/users", label: t("common.accounts"), icon: FileText },
    { href: "/admin/spin-history", label: t("common.spinHistory"), icon: History },
    { href: "/admin/settings", label: t("common.settings"), icon: Atom },
    { href: "/admin/admin-users", label: t("common.adminUsers"), icon: Users },
    { href: "/admin/team", label: t("common.team"), icon: Handshake },
    { href: "/admin/promotions", label: t("common.promotions"), icon: Tag },
    { href: "/admin/sale-commissions", label: t("common.saleCommission"), icon: Target },
    { href: "/admin/telegram/leads", label: t("common.telegram"), icon: MessageSquare },
    { href: "/admin/telegram/contacts", label: t("common.telegramContacts"), icon: UserCheck },
    { href: "/admin/customers/new", label: t("common.newCustomers"), icon: UserPlus },
    { href: "/admin/customers/old", label: t("common.oldCustomers"), icon: UserCheck },
    { href: "/admin/roles", label: t("common.roles"), icon: Shield },
    { href: "/admin/games", label: t("common.games") || "Games", icon: Dices },
    { href: "/admin/report-checker", label: t("common.reportChecker"), icon: ClipboardCheck },
    { href: "/admin/sb24/api-configurations", label: t("common.sb24ApiConfigurations"), icon: Network },
    { href: "/admin/sb24/daily-reports", label: t("common.sb24DailyReports"), icon: CalendarClock },
    { href: "/admin/sb24/cash-back", label: t("common.sb24CashBackReport"), icon: Coins },
  ];

  const spinManagementItems = navItems.filter(item =>
    ["/admin/prizes", "/admin/conditions", "/admin/result-control", "/admin/spin-history"].includes(item.href)
  );

  const settingItems = navItems.filter(item =>
    ["/admin/settings", "/admin/admin-users", "/admin/roles", "/admin/games", "/admin/team", "/admin/telegram/contacts"].includes(item.href)
  );

  const marketingItems = navItems.filter(item =>
    ["/admin/promotions", "/admin/sale-commissions"].includes(item.href)
  );

  // Customer section: the Telegram pages moved under Old Customers
  // (user request 2026-11-30 — leads are used to find new customers)
  const CUSTOMER_ORDER = ["/admin/customers/new", "/admin/customers/old", "/admin/telegram/leads"];
  const customerItems = navItems
    .filter(item => CUSTOMER_ORDER.includes(item.href))
    .sort((a, b) => CUSTOMER_ORDER.indexOf(a.href) - CUSTOMER_ORDER.indexOf(b.href));

  // SB24 section: partner API configurations, external daily reports, and the
  // cash back (account detail) report. API Configurations is for ADMIN and
  // SUPER_ADMIN only (user request 2026-12-29).
  const SB24_ORDER = ["/admin/sb24/api-configurations", "/admin/sb24/daily-reports", "/admin/sb24/cash-back"];
  const sb24Items = navItems
    .filter(item => SB24_ORDER.includes(item.href))
    .filter(item => item.href !== "/admin/sb24/api-configurations" || role === "ADMIN" || role === "SUPER_ADMIN")
    .sort((a, b) => SB24_ORDER.indexOf(a.href) - SB24_ORDER.indexOf(b.href));

  // Filter nav items based on permissions
  const canAccess = (href: string): boolean => {
    // SUPER_ADMIN or no permissions = full access
    if (role === "SUPER_ADMIN" || !permissions || permissions.length === 0) {
      return true;
    }
    // Check if any permission grants access to this href
    return permissions.some(perm => {
      const allowedPaths = permissionMap[perm];
      return allowedPaths && allowedPaths.some(path => href.startsWith(path));
    });
  };

  // Active when exact match, or nested under href — but a more specific
  // menu item that also matches wins (e.g. /admin/telegram vs /admin/telegram/contacts)
  const isActive = (href: string): boolean => {
    if (pathname === href) return true;
    if (!pathname.startsWith(href + "/")) return false;
    return !navItems.some(
      (other) =>
        other.href !== href &&
        pathname.startsWith(other.href) &&
        other.href.length > href.length
    );
  };

  const filteredNavItems = navItems.filter(item => canAccess(item.href));
  const filteredSpinManagementItems = spinManagementItems.filter(item => canAccess(item.href));
  const filteredSettingItems = settingItems.filter(item => canAccess(item.href));
  const filteredMarketingItems = marketingItems.filter(item => canAccess(item.href));
  const filteredCustomerItems = customerItems.filter(item => canAccess(item.href));
  const filteredSb24Items = sb24Items.filter(item => canAccess(item.href));

  // Check screen size
  useEffect(() => {
    const checkScreen = () => setIsSmallScreen(window.innerWidth < 1024);
    checkScreen();
    window.addEventListener("resize", checkScreen);
    return () => window.removeEventListener("resize", checkScreen);
  }, []);

  // Click outside to close sidebar on mobile
  useEffect(() => {
    if (!hidden && isSmallScreen) {
      const handleClickOutside = (e: MouseEvent) => {
        const sidebar = document.getElementById("admin-sidebar");
        const toggleBtn = document.getElementById("sidebar-toggle-btn");
        if (sidebar && !sidebar.contains(e.target as Node) && !toggleBtn?.contains(e.target as Node)) {
          onHiddenChange(true);
        }
      };
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [hidden, onHiddenChange, isSmallScreen]);

  if (hidden) return null;

  const sectionHeaderStyle = {
    padding: "11px 13px 3px",
    marginTop: "10px",
  } as const;

  return (
    <>
      {/* Overlay - only on small screens */}
      {isSmallScreen && (
        <div
          onClick={() => onHiddenChange(true)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(6,6,14,0.6)",
            backdropFilter: "blur(2px)",
            zIndex: 99,
          }}
        />
      )}
      <aside
        id="admin-sidebar"
        className="sb-shell"
        style={{
          position: "fixed",
          left: 0,
          top: 0,
          height: "100vh",
          width: collapsed ? "76px" : "260px",
          display: "flex",
          flexDirection: "column",
          zIndex: 100,
          transition: "width 0.3s ease, transform 0.3s ease",
          overflow: "hidden",
        }}
      >
      {/* Brand */}
      <div
        style={{
          height: "60px",
          display: "flex",
          alignItems: "center",
          padding: collapsed ? "0 12px" : "0 14px 0 16px",
          justifyContent: collapsed ? "center" : "space-between",
          flexShrink: 0,
          borderBottom: "1px solid rgba(20, 24, 40, 0.055)",
          margin: "0 0 2px",
        }}
      >
        <a
          href="/admin/dashboard"
          style={{ display: "flex", alignItems: "center", gap: "11px", textDecoration: "none", minWidth: 0 }}
        >
          <div
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "11px",
              background: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "17px",
              flexShrink: 0,
              overflow: "hidden",
              border: "1px solid #EAEBF1",
              boxShadow: "0 1px 3px rgba(15, 20, 40, 0.06)",
            }}
          >
            {adminLogoUrl ? (
              <img
                src={adminLogoUrl}
                alt="Admin Logo"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
                onError={(e) => { e.currentTarget.style.display = "none"; }}
              />
            ) : (
              <span>🎰</span>
            )}
          </div>
          {!collapsed && (
            <span
              style={{
                fontSize: "16px",
                fontWeight: 700,
                letterSpacing: "0.05em",
                whiteSpace: "nowrap",
                lineHeight: 1,
                fontFamily: "inherit",
                display: "inline-flex",
                alignItems: "baseline",
                gap: "3px",
              }}
            >
              <span style={{ color: "#1A1D27" }}>CUS</span>
              <span style={{ color: "#2563EB", fontWeight: 650 }}>SYSTEM</span>
            </span>
          )}
        </a>
        {/* Close button: mobile only, matching the original collapsed-state close */}
        {collapsed && isSmallScreen && (
          <button
            className="sb-close"
            onClick={() => onHiddenChange(true)}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: "7px",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <X style={{ width: "17px", height: "17px", color: "#8B90A7" }} />
          </button>
        )}
      </div>

      {/* Menu Label */}
      {!collapsed && (
        <div style={{ padding: "16px 16px 4px" }}>
          <span
            style={{
              fontSize: "10px",
              fontWeight: 650,
              color: "#B0B4C4",
              textTransform: "uppercase",
              letterSpacing: "0.1em",
            }}
          >
            {t("common.menu") || "Menu"}
          </span>
        </div>
      )}

      {/* Navigation */}
      <nav
        className="sb-nav"
        style={{
          flex: 1,
          overflowY: "auto",
          overflowX: "hidden",
          padding: "4px 10px 10px",
        }}
      >
        {/* Top-level: Dashboard + Report Checker + Accounts (Accounts is NOT part of Spin Management) */}
        {navItems.filter(item => ["/admin/dashboard", "/admin/report-checker", "/admin/users"].includes(item.href)).map((item) => {
          const isActive = pathname === item.href;
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${isActive ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}

        {/* Spin Management Section */}
        {!collapsed && filteredSpinManagementItems.length > 0 && (
          <div style={sectionHeaderStyle}>
            <button
              onClick={() => setSpinMgmtOpen(!spinMgmtOpen)}
              className="sb-section-toggle"
            >
              <span>{t("common.spinManagement")}</span>
              <ChevronRight style={{ width: "13px", height: "13px", transform: spinMgmtOpen ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
            </button>
          </div>
        )}

        {/* Spin Management Items */}
        {(collapsed || spinMgmtOpen) && filteredSpinManagementItems.map((item) => {
          const active = isActive(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${active ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}

        {/* Marketing Management Section */}
        {!collapsed && filteredMarketingItems.length > 0 && (
          <div style={sectionHeaderStyle}>
            <button
              onClick={() => setMarketingOpen(!marketingOpen)}
              className="sb-section-toggle"
            >
              <span>{t("common.marketingManagement")}</span>
              <ChevronRight style={{ width: "13px", height: "13px", transform: marketingOpen ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
            </button>
          </div>
        )}

        {/* Marketing Items */}
        {(collapsed || marketingOpen) && filteredMarketingItems.map((item) => {
          const active = isActive(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${active ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}

        {/* Customers Management Section */}
        {!collapsed && filteredCustomerItems.length > 0 && (
          <div style={sectionHeaderStyle}>
            <button
              onClick={() => setCustomersOpen(!customersOpen)}
              className="sb-section-toggle"
            >
              <span>{t("common.customersManagement")}</span>
              <ChevronRight style={{ width: "13px", height: "13px", transform: customersOpen ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
            </button>
          </div>
        )}

        {/* Customer Items */}
        {(collapsed || customersOpen) && filteredCustomerItems.map((item) => {
          const active = isActive(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${active ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}

        {/* SB24 Section */}
        {!collapsed && filteredSb24Items.length > 0 && (
          <div style={sectionHeaderStyle}>
            <button
              onClick={() => setSb24Open(!sb24Open)}
              className="sb-section-toggle"
            >
              <span>SB24</span>
              <ChevronRight style={{ width: "13px", height: "13px", transform: sb24EffectiveOpen ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
            </button>
          </div>
        )}

        {/* SB24 Items */}
        {(collapsed || sb24EffectiveOpen) && filteredSb24Items.map((item) => {
          const active = isActive(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${active ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}

        {/* Setting Section */}
        {!collapsed && filteredSettingItems.length > 0 && (
          <div style={sectionHeaderStyle}>
            <button
              onClick={() => setSettingOpen(!settingOpen)}
              className="sb-section-toggle"
            >
              <span>{t("common.setting")}</span>
              <ChevronRight style={{ width: "13px", height: "13px", transform: settingOpen ? "rotate(90deg)" : "rotate(0deg)", transition: "transform 0.2s" }} />
            </button>
          </div>
        )}

        {/* Setting Items */}
        {(collapsed || settingOpen) && filteredSettingItems.map((item) => {
          const active = isActive(item.href);
          return (
            <a
              key={item.href}
              href={item.href}
              className={`sb-item ${active ? "sb-active" : ""}`}
              style={{ justifyContent: collapsed ? "center" : "flex-start" }}
            >
              <item.icon style={{ width: "19px", height: "19px", flexShrink: 0, pointerEvents: "none" }} />
              {!collapsed && <span className="sb-item-label">{item.label}</span>}
            </a>
          );
        })}
      </nav>

      {/* Bottom */}
      <div className="sb-footer">
        <button
          className="sb-collapse"
          onClick={() => onCollapsedChange(!collapsed)}
          style={{ justifyContent: "center" }}
        >
          {collapsed ? (
            <ChevronRight style={{ width: "18px", height: "18px" }} />
          ) : (
            <>
              <ChevronLeft style={{ width: "18px", height: "18px" }} />
              <span>{t("common.collapse") || "Collapse"}</span>
            </>
          )}
        </button>
      </div>

      <style>{`
        #admin-sidebar.sb-shell {
          background: #FFFFFF;
          border-right: 1px solid #EAEBF1;
          box-shadow: 6px 0 24px rgba(15, 20, 40, 0.07);
        }
        #admin-sidebar .sb-nav::-webkit-scrollbar { width: 4px; }
        #admin-sidebar .sb-nav::-webkit-scrollbar-track { background: transparent; }
        #admin-sidebar .sb-nav::-webkit-scrollbar-thumb {
          background: rgba(20,24,40,0.14);
          border-radius: 4px;
        }
        #admin-sidebar .sb-item {
          font-family: var(--font-geist-sans), "Khmer Battambang", system-ui, sans-serif;
          display: flex;
          align-items: center;
          gap: 11px;
          line-height: 1.45;
          padding: 9px 12px;
          margin-bottom: 2px;
          border-radius: 10px;
          text-decoration: none;
          color: #5A6072;
          font-size: 13.5px;
          font-weight: 500;
          transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease;
          position: relative;
        }
        #admin-sidebar .sb-item:hover {
          background: #F3F4F8;
          color: #1A1D27;
        }
        #admin-sidebar .sb-item.sb-active {
          background: linear-gradient(135deg, #2563EB 0%, #9B7CF4 100%);
          color: #FFFFFF;
          font-weight: 600;
          border-radius: 12px;
          box-shadow: 0 6px 18px rgba(37, 99, 235, 0.32);
        }
        #admin-sidebar .sb-item.sb-active::before {
          content: "";
          position: absolute;
          left: -10px;
          top: 22%;
          height: 56%;
          width: 3px;
          border-radius: 3px;
          background: #2563EB;
          box-shadow: 0 0 8px rgba(37,99,235,0.55);
        }
        #admin-sidebar .sb-section-toggle {
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          padding: 7px 0;
          background: transparent;
          border: none;
          cursor: pointer;
          color: #9BA0B2;
          font-family: var(--font-geist-sans), "Khmer Battambang", system-ui, sans-serif;
          font-size: 10px;
          font-weight: 650;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          transition: color 0.18s ease;
        }
        #admin-sidebar .sb-section-toggle:hover { color: #4A5060; }
        #admin-sidebar .sb-close:hover { background: rgba(15,20,40,0.06); }
        #admin-sidebar .sb-footer {
          border-top: 1px solid #EAEBF1;
          padding: 6px;
          flexShrink: 0;
        }
        #admin-sidebar .sb-collapse {
          font-family: var(--font-geist-sans), "Khmer Battambang", system-ui, sans-serif;
          width: 100%;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 12px;
          border: none;
          border-radius: 10px;
          background: #F5F6FA;
          color: #5A6072;
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          transition: background 0.18s ease, color 0.18s ease;
        }
        #admin-sidebar .sb-collapse:hover {
          background: #ECEEF4;
          color: #1A1D27;
        }
      `}</style>
      </aside>
    </>
  );
}