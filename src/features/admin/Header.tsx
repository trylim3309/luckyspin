"use client";

import { LogOut, Settings, User, Menu, Sun, Moon } from "lucide-react";
import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { applyAdminTheme, readStoredAdminTheme } from "@/lib/admin-theme";

interface AdminUser {
  id: string;
  photoUrl?: string | null;
  name: string;
  fullName?: string;
  role: string;
  teams?: string[];
}

interface AdminHeaderProps {
  user: AdminUser | null;
  sidebarCollapsed: boolean;
  sidebarHidden: boolean;
  isSmallScreen: boolean;
  onSidebarToggle: () => void;
}

const languages = [
  { code: "en", name: "English", flag: "🇬🇧" },
  { code: "kh", name: "Khmer", flag: "🇰🇭" },
];

export function AdminHeader({ user, sidebarCollapsed, sidebarHidden, isSmallScreen, onSidebarToggle }: AdminHeaderProps) {
  const { locale, setLocale, t } = useLanguage();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [currentLang, setCurrentLang] = useState(languages[1]); // Default to Khmer
  const [isDark, setIsDark] = useState(false); // synced to the html class after hydration
  const userMenuRef = useRef<HTMLDivElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);

  // Pick up the theme the pre-paint script in (admin)/layout.tsx applied.
  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  // Sync currentLang when locale changes
  useEffect(() => {
    const lang = languages.find((l) => l.code === locale) || languages[1];
    setCurrentLang(lang);
  }, [locale]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserMenu(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setShowLangMenu(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
      window.location.href = "/admin/login";
    } catch {
      window.location.href = "/admin/login";
    }
  };

  const handleLanguageChange = (lang: typeof languages[0]) => {
    setLocale(lang.code as "en" | "kh");
    setCurrentLang(lang);
    setShowLangMenu(false);
  };

  const sidebarWidth = sidebarHidden ? 0 : (sidebarCollapsed ? 76 : 260);

  return (
    <header
      className="admin-header"
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        height: "60px",
        left: `${sidebarWidth}px`,
        background: "#FFFFFF",
        borderBottom: "1px solid #EAEBF1",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: isSmallScreen ? "0 14px" : "0 24px",
        zIndex: 50,
        transition: "left 0.3s ease",
      }}
    >
      {/* Left side - Menu button + User Badges */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "12px",
          minWidth: 0,
          ...(isSmallScreen ? { flex: "1 1 0%" } : {}),
        }}
      >
        {/* Sidebar Toggle Button — only on small screens (sidebar is always
            visible on desktop, so the burger has nothing to do there) */}
        {isSmallScreen && (
          <button
            id="sidebar-toggle-btn"
            onClick={onSidebarToggle}
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "8px",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              transition: "background 0.2s",
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = "#F4F5F7"}
            onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
          >
            <Menu style={{ width: "20px", height: "20px", color: "#6B7280" }} />
          </button>
        )}

        {/* User Badges — one bordered chip group (horizontally scrollable on small screens) */}
        {(user?.fullName || user?.teams) && (
          <div
            className={`hdr-badge-group${isSmallScreen ? " hdr-badge-scroll" : ""}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              minWidth: 0,
              padding: "4px",
              borderRadius: "12px",
              border: "1px solid rgba(20, 24, 40, 0.07)",
              background: "transparent",
              ...(isSmallScreen
                ? {
                    flex: "1 1 auto",
                    maxWidth: "none",
                    overflowX: "auto",
                    overflowY: "hidden",
                    scrollbarWidth: "none",
                    WebkitOverflowScrolling: "touch",
                  }
                : {}),
            }}
          >
            {user?.fullName && (
              <span className="hdr-badge"
                style={{
                  padding: "3px 10px",
                  borderRadius: "8px",
                  background: "#F1ECFE",
                  border: "1px solid #E0D5FB",
                  color: "#6535C8",
                  fontSize: "12.5px",
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flexShrink: 0,
                  ...(isSmallScreen ? { maxWidth: "none" } : { maxWidth: "180px" }),
                }}>
                {user.fullName}
              </span>
            )}
            {user?.teams?.map((team) => {
              const teamColor = team === "KING88" ? "#9333EA" : team === "SKY24" ? "#3B82F6" : "#F97316";
              return (
                <span key={team} style={{
                  padding: "3px 9px",
                  borderRadius: "8px",
                  background: `${teamColor}12`,
                  border: `1px solid ${teamColor}2E`,
                  color: teamColor,
                  fontSize: "11px",
                  fontWeight: 650,
                  letterSpacing: "0.04em",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}>
                  {team}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Actions */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: isSmallScreen ? "8px" : "14px",
          // On small screens the badge group is allowed to grow; keep a
          // guaranteed breathing room between it and the sun/moon icon.
          ...(isSmallScreen
            ? { marginLeft: "12px", flexShrink: 0 }
            : {}),
        }}
      >
        {/* Theme toggle (sun/moon) */}
        <button
          id="admin-theme-toggle"
          onClick={() => {
            const next = document.documentElement.classList.contains("dark") ? "light" : "dark";
            applyAdminTheme(next);
            setIsDark(next === "dark");
          }}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          title={isDark ? "Switch to light mode" : "Switch to dark mode"}
          style={{
            width: "30px",
            height: "30px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "9px",
            border: "1px solid rgba(20,24,40,0.08)",
            background: "transparent",
            color: "#5A6072",
            cursor: "pointer",
            flexShrink: 0,
            lineHeight: 1,
            transition: "background 0.2s, border-color 0.2s",
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = "#F3F4F8"}
          onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {/* Language Selector */}
        <div style={{ position: "relative" }} ref={langMenuRef}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowLangMenu(!showLangMenu);
              setShowUserMenu(false);
            }}
            aria-label={`Switch language — current: ${currentLang.name}`}
            title={currentLang.name}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "30px",
              height: "30px",
              fontSize: "16px",
              borderRadius: "9px",
              border: "1px solid rgba(20,24,40,0.08)",
              background: "transparent",
              cursor: "pointer",
              flexShrink: 0,
              lineHeight: 1,
              transition: "background 0.2s, border-color 0.2s",
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = "#F3F4F8"}
            onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
          >
            <span aria-hidden style={{ fontSize: "16px", lineHeight: 1 }}>{currentLang.flag}</span>
          </button>

          {showLangMenu && (
            <div
              className="hdr-menu"
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                right: 0,
                width: "172px",
                background: "#FFFFFF",
                borderRadius: "12px",
                boxShadow: "0 16px 44px rgba(15, 20, 40, 0.16), 0 2px 8px rgba(15, 20, 40, 0.07)",
                border: "1px solid #ECEEF3",
                overflow: "hidden",
                zIndex: 200,
              }}
            >
              {languages.map((lang) => {
                const isActiveLang = locale === lang.code;
                return (
                <button
                  key={lang.code}
                  onClick={() => handleLanguageChange(lang)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "9px",
                    width: "100%",
                    padding: "9px 13px",
                    border: "none",
                    background: isActiveLang ? "#EFF6FF" : "transparent",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: isActiveLang ? 600 : 450,
                    color: isActiveLang ? "#6535C8" : "#3D4354",
                    transition: "background 0.2s",
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#F3F4F8"}
                  onMouseLeave={(e) => e.currentTarget.style.background = isActiveLang ? "#EFF6FF" : "transparent"}
                >
                  <span style={{ fontSize: "15px", lineHeight: 1 }}>{lang.flag}</span>
                  <span>{lang.name}</span>
                  {isActiveLang && (
                    <span style={{ marginLeft: "auto", width: "6px", height: "6px", borderRadius: "50%", background: "#2563EB" }} />
                  )}
                </button>
                );
              })}
            </div>
          )}
        </div>

        {/* User Dropdown */}
        <div style={{ position: "relative" }} ref={userMenuRef}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowUserMenu(!showUserMenu);
              setShowLangMenu(false);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "4px 10px 4px 4px",
              border: "none",
              background: "transparent",
              cursor: "pointer",
              borderRadius: "12px",
              transition: "background 0.2s",
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = "#F5F6FA"}
            onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
          >
            <div
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "50%",
                background: "linear-gradient(135deg, #2563EB 0%, #60A5FA 100%)",
                boxShadow: "0 3px 10px rgba(37, 99, 235, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {user?.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }} />
              ) : (
                <span style={{ color: "#FFFFFF", fontSize: "13.5px", fontWeight: 650 }}>
                  {user?.name?.charAt(0)?.toUpperCase() || "A"}
                </span>
              )}
            </div>
            {!isSmallScreen && (
              <div style={{ textAlign: "left" }}>
                <div style={{ fontSize: "13.5px", fontWeight: 600, color: "#1A1D27" }}>
                  {user?.name || "Admin"}
                </div>
                <div style={{ fontSize: "11.5px", color: "#6B7280", marginTop: "1px" }}>
                  {user?.role || "Admin"}
                </div>
              </div>
            )}
          </button>

          {showUserMenu && (
            <div
              className="hdr-menu"
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                right: 0,
                width: "216px",
                background: "#FFFFFF",
                borderRadius: "12px",
                boxShadow: "0 16px 44px rgba(15, 20, 40, 0.16), 0 2px 8px rgba(15, 20, 40, 0.07)",
                border: "1px solid #ECEEF3",
                overflow: "hidden",
                zIndex: 200,
              }}
            >
              <div
                style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid #ECEEF3",
                  background: "linear-gradient(135deg, #FBFAFF 0%, #F6F4FD 100%)",
                }}
              >
                <div style={{ fontSize: "13.5px", fontWeight: 650, color: "#1A1D27" }}>
                  {user?.name}
                </div>
                <div style={{ fontSize: "11.5px", color: "#6B7280" }}>{user?.role}</div>
              </div>
              <div style={{ padding: "8px 0" }}>
                <Link
                  href={`/admin/admin-users/${user?.id || ""}`}
                  onClick={() => setShowUserMenu(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 16px",
                    color: "#495057",
                    fontSize: "14px",
                    textDecoration: "none",
                    transition: "background 0.2s",
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#F4F5F7"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                >
                  <User style={{ width: "16px", height: "16px" }} />
                  <span>{t("common.profile")}</span>
                </Link>
                <a
                  href="#"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    padding: "10px 16px",
                    color: "#495057",
                    fontSize: "14px",
                    textDecoration: "none",
                    transition: "background 0.2s",
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#F4F5F7"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                >
                  <Settings style={{ width: "16px", height: "16px" }} />
                  <span>{t("common.settings")}</span>
                </a>
              </div>
              <div style={{ padding: "8px 0", borderTop: "1px solid #E2E8F0" }}>
                <button
                  onClick={handleSignOut}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    width: "100%",
                    padding: "10px 16px",
                    border: "none",
                    background: "transparent",
                    cursor: "pointer",
                    color: "#EA3943",
                    fontSize: "14px",
                    transition: "background 0.2s",
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "#FEF2F2"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                >
                  <LogOut style={{ width: "16px", height: "16px" }} />
                  <span>{t("common.signOut")}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .hdr-menu {
          animation: hdrIn 0.16s ease;
          transform-origin: top right;
        }
        @keyframes hdrIn {
          from { opacity: 0; transform: translateY(-4px) scale(0.98); }
          to { opacity: 1; transform: none; }
        }
        .hdr-badge-group {
          max-width: 42vw;
          overflow: hidden;
        }
        .hdr-badge-scroll {
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-x: contain;
        }
        .hdr-badge-scroll::-webkit-scrollbar {
          display: none;
          width: 0;
          height: 0;
        }
        #sidebar-toggle-btn:hover {
          background: #F3F4F8;
        }
        #sidebar-toggle-btn:active {
          background: #E9EBF1;
          transform: scale(0.94);
        }
        #sidebar-toggle-btn {
          transition: background 0.15s ease, transform 0.1s ease;
        }
      `}</style>
    </header>
  );
}