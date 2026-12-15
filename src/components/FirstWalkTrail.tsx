/**
 * FirstWalkTrail — a minimal 3-step onboarding widget.
 *
 * Appears as a floating strip for new users.
 * Steps: Visit Map → Explore a Tree → Contribute (add tree or offering).
 * Auto-completes steps as the user navigates.
 *
 * The guide must never obstruct the journey:
 *  • it steps aside while any dialog, drawer, sheet or focus flow is open
 *    (UIFlowContext), on the Add Tree route, and while the wanderer is
 *    typing (so the mobile keyboard never pushes it over a form);
 *  • it can be minimised to a small pill (reversible) or closed (permanent),
 *    each with a full-size, labelled touch target.
 * Stepping aside never touches the underlying form, so unfinished
 * contributions are left exactly as they were.
 */
import { useEffect, useReducer } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useQuietMode } from "@/contexts/QuietModeContext";
import { useUIFlow } from "@/contexts/UIFlowContext";
import { Link, useLocation } from "react-router-dom";
import { MapPin, TreeDeciduous, Gift, Check, X, ChevronRight, ChevronDown, Footprints } from "lucide-react";
import { useFirstWalk, type WalkStep } from "@/hooks/use-first-walk";
import { ROUTES } from "@/lib/routes";

const STEP_META: Record<WalkStep, { icon: typeof MapPin; label: string; hint: string; to: string }> = {
  "visit-map":    { icon: MapPin,        label: "Visit the Map",     hint: "Discover ancient trees worldwide",  to: ROUTES.MAP },
  "explore-tree": { icon: TreeDeciduous, label: "Explore a Tree",    hint: "Tap any marker to meet a tree",     to: ROUTES.MAP },
  "contribute":   { icon: Gift,          label: "Contribute",        hint: "Add a tree or leave an offering",   to: ROUTES.ADD_TREE },
};

/** Routes where the trail must not appear: sign-in flows and focused contribution. */
const QUIET_ROUTE_PREFIXES = ["/auth", "/reset-password", "/welcome", "/~oauth", ROUTES.ADD_TREE];

const EDITABLE_SELECTOR =
  'textarea, select, [contenteditable=""], [contenteditable="true"], ' +
  'input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"])' +
  ':not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="hidden"])';

/** True while a text field has focus — on phones this is when the soft keyboard is up. */
function isEditableElement(el: Element | null): boolean {
  return !!el && typeof el.matches === "function" && el.matches(EDITABLE_SELECTOR);
}

/**
 * Re-renders on focus changes and reports whether a text field is focused.
 * The answer is read at render time rather than stored, because removing a
 * focused field (e.g. a dialog closing) fires no focusout in most browsers;
 * any later re-render (such as the flow gate reopening) then reads the truth.
 */
function useIsEditing(): boolean {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      // Re-read after focus settles so moving between fields doesn't flicker the trail.
      frame = requestAnimationFrame(bump);
    };
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", sync);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", sync);
    };
  }, []);
  return typeof document !== "undefined" && isEditableElement(document.activeElement);
}

const FirstWalkTrail = () => {
  const { steps, completed, finished, dismissed, dismiss, minimised, setMinimised, currentIndex } = useFirstWalk();
  const { showOnboardingNudges } = useQuietMode();
  const { popupsAllowed } = useUIFlow();
  const editing = useIsEditing();
  const location = useLocation();

  const onQuietRoute = QUIET_ROUTE_PREFIXES.some((prefix) => location.pathname.startsWith(prefix));

  // Never render over the journey: finished, closed, quiet route, nudges off,
  // a dialog / focus flow is open, or the wanderer is typing.
  if (finished || dismissed || onQuietRoute || !showOnboardingNudges || !popupsAllowed || editing) return null;

  const progress = completed.size;

  if (minimised) {
    return (
      <div
        data-testid="first-walk-minimised"
        className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] md:bottom-6 left-4 z-[55]"
      >
        <button
          type="button"
          onClick={() => setMinimised(false)}
          aria-expanded={false}
          aria-label={`Open Your First Walk, ${progress} of ${steps.length} steps walked`}
          className="flex items-center gap-2 min-h-11 px-3.5 rounded-full border backdrop-blur-md shadow-lg text-xs font-serif text-foreground/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={{
            background: "hsl(var(--card) / 0.92)",
            borderColor: "hsl(var(--primary) / 0.25)",
          }}
        >
          <Footprints className="w-3.5 h-3.5 text-primary" aria-hidden />
          <span>First Walk</span>
          <span className="text-[10px] font-sans text-primary">{progress}/{steps.length}</span>
        </button>
      </div>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.5, delay: 1.5 }}
        id="first-walk-trail"
        role="region"
        aria-label="Your First Walk"
        data-testid="first-walk-trail"
        className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+72px)] md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-80 z-[55]"
      >
        <div
          className="rounded-2xl border backdrop-blur-md shadow-xl overflow-hidden"
          style={{
            background: "hsl(var(--card) / 0.92)",
            borderColor: "hsl(var(--primary) / 0.2)",
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between pl-4 pr-1 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-serif text-foreground/80">Your First Walk</span>
              <span
                className="text-[9px] px-1.5 py-0.5 rounded-full font-sans"
                style={{
                  background: "hsl(var(--primary) / 0.1)",
                  color: "hsl(var(--primary))",
                }}
              >
                {progress}/{steps.length}
              </span>
            </div>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setMinimised(true)}
                aria-expanded={true}
                aria-controls="first-walk-trail"
                className="w-11 h-11 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Minimise Your First Walk"
                title="Minimise"
              >
                <ChevronDown className="w-4 h-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="w-11 h-11 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Close Your First Walk"
                title="Close"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
          </div>

          {/* Progress bar */}
          <div className="px-4 pb-2">
            <div className="h-1 rounded-full overflow-hidden" style={{ background: "hsl(var(--muted) / 0.5)" }}>
              <motion.div
                className="h-full rounded-full"
                style={{ background: "hsl(var(--primary))" }}
                initial={{ width: 0 }}
                animate={{ width: `${(progress / steps.length) * 100}%` }}
                transition={{ duration: 0.6, ease: "easeOut" }}
              />
            </div>
          </div>

          {/* Steps */}
          <div className="px-3 pb-3 space-y-1">
            {steps.map((step, i) => {
              const meta = STEP_META[step];
              const Icon = meta.icon;
              const done = completed.has(step);
              const isCurrent = i === currentIndex;

              return (
                <Link
                  key={step}
                  to={meta.to}
                  className={`
                    flex items-center gap-3 px-3 py-2 rounded-xl transition-all duration-200
                    ${isCurrent
                      ? "bg-primary/8 border border-primary/20"
                      : done
                        ? "opacity-60"
                        : "opacity-40"
                    }
                    ${!done ? "hover:bg-primary/5" : ""}
                  `}
                >
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors"
                    style={{
                      background: done
                        ? "hsl(var(--primary) / 0.15)"
                        : isCurrent
                          ? "hsl(var(--primary) / 0.1)"
                          : "hsl(var(--muted) / 0.3)",
                    }}
                  >
                    {done ? (
                      <Check className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <Icon className="w-3.5 h-3.5" style={{ color: isCurrent ? "hsl(var(--primary))" : "hsl(var(--muted-foreground))" }} />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs font-serif ${done ? "line-through text-muted-foreground" : "text-foreground/85"}`}>
                      {meta.label}
                    </p>
                    {isCurrent && (
                      <p className="text-[10px] text-muted-foreground/60 leading-tight">{meta.hint}</p>
                    )}
                  </div>
                  {isCurrent && !done && (
                    <ChevronRight className="w-3.5 h-3.5 text-primary/50 shrink-0" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default FirstWalkTrail;
