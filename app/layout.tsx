import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import "./professional-ui.css";
import "./visual-hierarchy.css";
import "./chat.css";
import "./appearance.css";
import "./icon-palette.css";
import "./weather-effects.css";
import "./activity-track.css";
import "./landing.css";
import "./project-author.css";
import "./design-polish.css";
import "./overlay-viewport.css";
import { APPEARANCE_TIME_ZONE, DEFAULT_COLOR, customPalette, THEME_CACHE_KEY, THEMES, TIME_PERIODS } from "./lib/appearance";
import type { Metadata, Viewport } from "next";
import { ReactNode } from "react";
import ClientLayout from "./ClientLayout";

export const metadata: Metadata = {
  title: {
    default: "Dolní Lhota v pohybu",
    template: "%s · Dolní Lhota v pohybu",
  },
  description: "Běžecká a pohybová výzva Dolní Lhota.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: { url: `/install/${process.env.NEXT_PUBLIC_CREST_VERSION}/crest-192.png`, sizes: "192x192", type: "image/png" },
    apple: { url: `/install/${process.env.NEXT_PUBLIC_CREST_VERSION}/crest-180.png`, sizes: "180x180", type: "image/png" },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#17364b",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="cs" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html:`(function(){try{if(location.pathname!=="/")return;var installed=(window.matchMedia&&window.matchMedia("(display-mode: standalone)").matches)||navigator.standalone===true||typeof window.LhotaNativeGps?.postMessage==="function";if(installed||location.hash.startsWith("#run-"))location.replace("/app"+location.search+location.hash);}catch(e){}})();`}}/>
        <script dangerouslySetInnerHTML={{__html:`(function(){window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__lhotaInstallPrompt=e;});window.addEventListener("appinstalled",function(){window.__lhotaInstallPrompt=null;});})();`}}/>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{
          if(["/","/login","/obnoveni-hesla"].includes(location.pathname))return;
          var s=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_CACHE_KEY)})||"null");
          if(!s)return;
          var t=s.theme==="white"?"light":s.theme;
          if(!${JSON.stringify(THEMES)}.includes(t))t="default";
          var r=document.documentElement;
          var color=/^#[0-9a-f]{6}$/i.test(s.customColor)?s.customColor:${JSON.stringify(DEFAULT_COLOR)};
          var palette=(${customPalette.toString()})(color);
          var lightColor=palette.light;
          r.dataset.theme=t==="light"||t==="kids"||(t==="custom"&&lightColor)?"white":t;
          r.dataset.appearance=t;
          r.toggleAttribute("data-solid-theme",s.gradientEnabled===false);
          if(t==="auto"||t==="weather"){
            var hour=Number(new Intl.DateTimeFormat("cs-CZ",{timeZone:${JSON.stringify(APPEARANCE_TIME_ZONE)},hour:"numeric",hourCycle:"h23"}).format(new Date()));
            r.dataset.autoPeriod=${JSON.stringify(TIME_PERIODS)}.find(function(p){return hour<p[0]})[1];
          }
          if(t==="custom")Object.entries(palette.variables).forEach(function(pair){r.style.setProperty(pair[0],pair[1]);});
        }catch(e){}})();` }} />
      </head>
      <body><ClientLayout>{children}</ClientLayout></body>
    </html>
  );
}



