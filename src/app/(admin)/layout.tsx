import { AdminLayoutClient } from "@/features/admin/AdminLayoutClient";
import { LanguageProvider } from "@/i18n/LanguageProvider";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <LanguageProvider>
      <AdminLayoutClient>{children}</AdminLayoutClient>
    </LanguageProvider>
  );
}