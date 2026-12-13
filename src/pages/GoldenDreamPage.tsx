import { useState, useCallback, useEffect, useRef, lazy, Suspense } from "react";
import { Link, useLocation } from "react-router-dom";
import { useDocumentTitle } from "@/hooks/use-document-title";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import TetolBreadcrumb from "@/components/TetolBreadcrumb";
import TetolBridge from "@/components/TetolBridge";
import { BookOpen, Cherry, Archive, Map, Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/routes";
import { CROWN_GROWTHS, MATURITY_LABEL } from "@/data/crown/growths";

import LevelEntrance from "@/components/LevelEntrance";
import { useEntranceOnce } from "@/hooks/use-entrance-once";
import { useFullscreen } from "@/hooks/use-fullscreen";
import FullscreenShell from "@/components/FullscreenShell";
import FullscreenToggle from "@/components/FullscreenToggle";
import goldenDreamBanner from "@/assets/golden-dream-splash-2.png";
import goldenDreamNight from "@/assets/golden-dream-night.jpeg";


const EncounterEconomyManifesto = lazy(() => import("@/components/economy/EncounterEconomyManifesto"));

const goldenDreamRooms = [
  {
    id: "current",
    title: "The Living Guide",
    description: "S33D as it is today",
    icon: BookOpen,
    notionUrl: "https://clammy-viscount-ddb.notion.site/ebd/21615b58480d802187b2cff864277413",
  },
  {
    id: "encounter-economy",
    title: "Encounter Economy",
    description: "The deeper philosophy of S33D",
    icon: Leaf,
  },
  {
    id: "archives",
    title: "Archives",
    description: "Past versions of the Golden Dream · opens iCloud",
    icon: Archive,
    externalUrl: "https://www.icloud.com/iclouddrive/0a8LpBMrWx1WVlDW9HOdNI0-Q#Golden_Dream_V2.0",
  },
  {
    id: "fruit",
    title: "What is growing",
    description: "Growths being tended in the Crown",
    icon: Cherry,
    to: "#growing",
  },
  {
    id: "roadmap",
    title: "Living Roadmap",
    description: "The evolving S33D ecosystem",
    icon: Map,
    to: ROUTES.ROADMAP,
  },
];

const tileStyle =
  "block h-full w-full rounded-xl border border-border/50 bg-card/60 p-3 text-center shadow backdrop-blur-sm hover:border-primary/40 hover:bg-card/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary md:p-5";

function CrownDoor({ room, onOpen }: { room: typeof goldenDreamRooms[number]; onOpen: () => void }) {
  const Icon = room.icon;
  const content = (
    <>
      <Icon aria-hidden className="mx-auto mb-2 h-7 w-7 text-primary" />
      <span className="block font-serif text-sm tracking-wide md:text-base">{room.title}</span>
      <span className="block text-xs text-muted-foreground">{room.description}</span>
    </>
  );
  const id = `crown-door-${room.id}`;
  if (room.externalUrl) {
    return <a id={id} className={tileStyle} href={room.externalUrl} target="_blank" rel="noopener noreferrer">{content}</a>;
  }
  if (room.to) return <Link id={id} className={tileStyle} to={room.to}>{content}</Link>;
  return <button id={id} className={tileStyle} type="button" onClick={onOpen}>{content}</button>;
}

const GoldenDreamPage = () => {
  useDocumentTitle("yOur Golden Dream");
  const location = useLocation();
  const prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const { showEntrance, dismissEntrance } = useEntranceOnce("golden-dream", !prefersReducedMotion);
  const roomToRefocus = useRef<string | null>(null);
  const { isFullscreen, enterFullscreen, exitFullscreen } = useFullscreen();
  const [coverDismissed, setCoverDismissed] = useState(false);
  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const isDark = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

  const handleEntranceComplete = useCallback(() => dismissEntrance(), [dismissEntrance]);

  useEffect(() => {
    if (showEntrance || activeRoom) return;
    if (roomToRefocus.current) {
      document.getElementById(`crown-door-${roomToRefocus.current}`)?.focus();
      roomToRefocus.current = null;
      return;
    }
    if (location.hash !== "#growing") return;
    const state = location.state as { growthId?: string; opener?: string } | null;
    const growth = CROWN_GROWTHS.find(({ id }) => id === state?.growthId);
    const focusId = growth
      ? `crown-growth-${growth.id}-${state?.opener === "agent-garden" ? "agent-garden" : "folio"}`
      : "growing";
    document.getElementById(focusId)?.focus();
  }, [activeRoom, location, showEntrance]);

  function returnToRoomDoor() {
    roomToRefocus.current = activeRoom;
    setActiveRoom(null);
  }

  if (showEntrance) {
    return <LevelEntrance phases={[{ src: isDark ? goldenDreamNight : goldenDreamBanner, alt: "The Crown" }]} phaseDuration={1200} fadeDuration={600} onComplete={handleEntranceComplete} />;
  }

  // Fullscreen Notion view
  if (isFullscreen && activeRoom && activeRoom !== "roadmap") {
    const room = goldenDreamRooms.find((r) => r.id === activeRoom);
    return (
      <FullscreenShell active tone="page">
        <FullscreenToggle isFullscreen onToggle={exitFullscreen} />
        <iframe
          src={room?.notionUrl}
          width="100%"
          height="100%"
          style={{ border: 0 }}
          allowFullScreen
          title={room?.title}
        />
      </FullscreenShell>
    );
  }

  // Encounter Economy room
  if (activeRoom === "encounter-economy") {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Header />
        <main className="pt-28 pb-8 px-4">
          <div className="max-w-3xl mx-auto">
            <div className="flex items-center justify-between mb-6">
              <Button
                variant="ghost"
                size="sm"
                onClick={returnToRoomDoor}
                className="text-muted-foreground hover:text-foreground"
              >
                ← Back to Golden Dream
              </Button>
            </div>
            <Suspense fallback={<div className="py-12 text-center text-muted-foreground text-sm">Breathing…</div>}>
              <EncounterEconomyManifesto />
            </Suspense>
          </div>
        </main>
        <Footer />
      </div>
    );
  }


  // Notion room
  if (activeRoom) {
    const room = goldenDreamRooms.find((r) => r.id === activeRoom);
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Header />
        <main className="pt-28 pb-8 px-4">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center justify-between mb-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={returnToRoomDoor}
                className="text-muted-foreground hover:text-foreground"
              >
                ← Back to Golden Dream
              </Button>
              <FullscreenToggle
                isFullscreen={false}
                onToggle={enterFullscreen}
                position="top-right"
                className="relative top-auto right-auto"
              />
            </div>

            <div className="relative rounded-xl border border-border/40 overflow-hidden">
              <iframe
                src={room?.notionUrl}
                width="100%"
                height="800"
                style={{ border: 0 }}
                allowFullScreen
                title={room?.title}
              />
              {isDark && !coverDismissed && (
                <button
                  type="button"
                  className="absolute inset-0 flex w-full cursor-pointer flex-col items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-primary"
                  onClick={() => setCoverDismissed(true)}
                >
                  <img
                    src={goldenDreamNight}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-8 left-0 right-0 text-center text-xs font-serif uppercase tracking-[0.3em] text-[#dfbf6c] motion-safe:animate-pulse">
                    Open the Living Guide
                  </span>
                </button>
              )}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // Home screen
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <main className="relative pt-20 pb-8">
        <TetolBreadcrumb />
        {/* Background image */}
        <div className="absolute inset-0 z-0">
          <img
            src={goldenDreamBanner}
            alt=""
            className="w-full h-full object-cover brightness-125 saturate-110"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-transparent to-background/70" />
          <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 30%, hsl(42 95% 55% / 0.25), transparent 60%)' }} />
        </div>

        <div className="relative z-10 max-w-4xl mx-auto px-4 pt-16 pb-12">
          <h1 className="text-4xl md:text-5xl font-serif text-center mb-3 tracking-wider drop-shadow-lg">
            yOur Golden Dream
          </h1>
          <p className="text-center text-muted-foreground mb-12 text-lg font-serif italic">
            A living vision for the future
          </p>

          <div className="grid gap-8">
            <section aria-labelledby="crown-present">
              <h2 id="crown-present" className="mb-3 font-serif text-lg">The Tree as it is</h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-5">
                {goldenDreamRooms.slice(0, 3).map((room) => (
                  <CrownDoor key={room.id} room={room} onOpen={() => setActiveRoom(room.id)} />
                ))}
              </div>
            </section>

            <section aria-labelledby="crown-becoming">
              <h2 id="crown-becoming" className="mb-3 font-serif text-lg">What is growing</h2>
              <div className="grid grid-cols-2 gap-3 md:gap-5">
                {goldenDreamRooms.slice(3).map((room) => (
                  <CrownDoor key={room.id} room={room} onOpen={() => setActiveRoom(room.id)} />
                ))}
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                A future Tree is tended here, room by room. Its first candidates will be shown when they are ready to share.
              </p>
            </section>
          </div>

          <section aria-labelledby="growing" className="mt-8 rounded-xl border border-border/50 bg-card/70 p-4">
            <h2 id="growing" tabIndex={-1} className="scroll-mt-24 font-serif text-lg">Growth Folios</h2>
            <ul className="mt-3 space-y-3">
              {CROWN_GROWTHS.map((growth) => (
                <li key={growth.id} className="min-w-0">
                  <h3 className="font-serif text-base">{growth.title}</h3>
                  <p className="mt-1 text-sm">{growth.subtitle}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {MATURITY_LABEL[growth.maturity]} · recorded by {growth.maturitySetBy.by} ·{" "}
                    <time dateTime={growth.maturitySetBy.date}>{growth.maturitySetBy.date}</time>
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                    <Link
                      id={`crown-growth-${growth.id}-folio`}
                      to={ROUTES.CROWN_GROWTH(growth.id)}
                      className="scroll-mt-24 underline underline-offset-4"
                    >
                      Read Growth Folio
                    </Link>
                    <Link
                      id={`crown-growth-${growth.id}-agent-garden`}
                      to={`${ROUTES.CROWN_GROWTH(growth.id)}#folio-agent-garden`}
                      className="scroll-mt-24 underline underline-offset-4"
                    >
                      Who has tended it
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <TetolBridge />
      </main>
      <Footer />
    </div>
  );
};

export default GoldenDreamPage;
