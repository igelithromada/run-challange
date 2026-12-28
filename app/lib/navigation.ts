import {
  Info,
  Smartphone,
  Camera,
  CloudSun,
  CalendarDays,
  ListChecks,
  Map,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trophy,
  TrendingUp,
  Users,
} from "lucide-react";

export type NavigationItem = {
  id: string;
  label: string;
  route: string;
  group: "activity" | "community" | "tools" | "system";
  adminOnly?: boolean;
  Icon: typeof ListChecks;
};

export const NAVIGATION_ITEMS: NavigationItem[] = [
  { id: "myrun", label: "Moje záznamy", route: "/myruns", group: "activity", Icon: ListChecks },
  { id: "gallery", label: "Moje galerie", route: "/gallery", group: "tools", Icon: Camera },
  { id: "progress", label: "Můj pokrok", route: "/progress", group: "activity", Icon: TrendingUp },
  { id: "trainer", label: "Tréninkový plán", route: "/trainer", group: "activity", Icon: CalendarDays },

  { id: "teams", label: "Týmy", route: "/teams", group: "community", Icon: Users },
  { id: "challenges", label: "Výzvy a akce", route: "/challenges", group: "community", Icon: Target },

  { id: "statistics", label: "Výsledky", route: "/statistics", group: "community", Icon: Trophy },
  { id: "weather", label: "Počasí", route: "/weather", group: "tools", Icon: CloudSun },
  { id: "routes", label: "Doporučené trasy", route: "/routes", group: "tools", Icon: Map },

  { id: "settings", label: "Nastavení", route: "/settings", group: "system", Icon: SlidersHorizontal },
  { id: "android", label: "Aplikace Android", route: "/android", group: "system", Icon: Smartphone },
  { id: "about", label: "O projektu", route: "/about", group: "system", Icon: Info },
  { id: "admin", label: "Administrace", route: "/admin", group: "system", adminOnly: true, Icon: ShieldCheck },
];

export const NAVIGATION_GROUPS: Array<{ id: NavigationItem["group"]; label: string }> = [
  { id: "activity", label: "Moje aktivita" },
  { id: "community", label: "Komunita" },
  { id: "tools", label: "Nástroje" },
  { id: "system", label: "Aplikace" },
];

