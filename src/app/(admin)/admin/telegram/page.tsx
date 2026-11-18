import { redirect } from "next/navigation";
import TelegramPage from "@/features/admin/telegram/TelegramPage";

// When TELE CRM is configured, the Telegram menu item opens it in a new tab.
// This page handles direct visits (bookmarks/typed URLs) with a redirect,
// and falls back to the legacy internal bot page while no URL is set.
export default function AdminTelegramPage() {
  const crmUrl = process.env.NEXT_PUBLIC_TELE_CRM_URL;
  if (crmUrl) {
    redirect(crmUrl);
  }
  return <TelegramPage />;
}
