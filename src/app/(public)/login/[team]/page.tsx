import { notFound } from "next/navigation";
import { existsSync } from "fs";
import { join } from "path";
import LoginCard from "@/features/marketing/LoginCard";
import { TEAM_BRANDS, resolveTeamBrand } from "@/lib/team-brand";

type Props = { params: Promise<{ team: string }> };

export function generateStaticParams() {
  return Object.keys(TEAM_BRANDS).map((team) => ({ team }));
}

export async function generateMetadata({ params }: Props) {
  const { team: slug } = await params;
  const brand = resolveTeamBrand(slug);
  return {
    title: brand ? `${brand.name} — Sign In` : "Sign In",
    description: brand ? `${brand.name} member login` : undefined,
  };
}

/**
 * Team-branded player login: /login/king88, /login/sky24, /login/b88.
 * Optional per-team logo: drop public/logos/<slug>.png — picked up automatically.
 */
export default async function TeamLoginPage({ params }: Props) {
  const { team: slug } = await params;
  const brand = resolveTeamBrand(slug);
  if (!brand) notFound();

  let logo: string | null = brand.logo;
  if (!logo) {
    const candidate = join(process.cwd(), "public", "logos", `${brand.slug}.png`);
    if (existsSync(candidate)) logo = `/logos/${brand.slug}.png`;
  }

  return <LoginCard brand={{ ...brand, logo }} />;
}
