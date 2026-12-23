"use client";
// The guided tour. Three rules shape the implementation:
//
// 1. The rest of the page is blurred, never hidden. The user keeps their bearings and can see the very
//    thing being described, so a step reads as "this thing, here" rather than as an unrelated modal.
// 2. The spotlight is a hole in the blur, not a clone of the element. The real avatar (or the real
//    button) stays live and unblurred, so nothing has to be kept in sync with a copy.
// 3. Leaving is always one click away. Skip is present in every phase, Escape works, and the tour is
//    recorded as seen so it never ambushes the user a second time.
// 4. It never blocks the product. This is a coach mark, not a modal: the blur lets clicks through, nothing
//    is aria-hidden, and focus is not trapped. A real user was able to reach the page but not its buttons
//    while an aria-modal dialog sat on top, and the first thing a new account does is press "Add field".
//    Touching anything outside the tour hands control back and closes it — the guide steps aside instead of
//    hovering over the form the user just opened.
import { useCallback, useEffect, useRef, useState } from "react";
import { callApi, jsonInit } from "@/lib/client/api";
import { TOUR, type TourCopy, type TourLanguage } from "@/lib/tour/copy";
import { AssistantAvatar } from "@/components/chat/AssistantAvatar";
import { t } from "@/lib/i18n/t";

type Props = { language: TourLanguage };

type Box = { top: number; left: number; width: number; height: number };

/** Room to breathe around the spotlit element, so the ring never touches it. */
const HOLE_PAD = 10;
/** Gap between the spotlight and the card. */
const GAP = 14;

/** Applied inline, not in CSS: the minifier drops the unprefixed `backdrop-filter` when both are present. */
const BLUR = { backdropFilter: "blur(7px) saturate(0.85)", WebkitBackdropFilter: "blur(7px) saturate(0.85)" } as const;
const CARD_MAX = 352;

function boxOf(rect: DOMRect | null, pad = 0): Box | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  return { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 };
}

/** Marks the tour's own subtree, which must never be measured as a target. */
const TOUR_ROOT = "[data-tour-root]";

/**
 * A target is only usable if it is actually on screen right now. Candidates inside the tour are skipped:
 * the card draws its own avatar, and measuring that one made the spotlight chase its own card.
 */
function visibleBox(selector: string | null, pad = 0): Box | null {
  if (!selector) return null;
  const element = [...document.querySelectorAll(selector)].find((node) => !node.closest(TOUR_ROOT));
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (rect.bottom < 0 || rect.top > window.innerHeight) return null;
  return boxOf(rect, pad);
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

const AVATAR_SELECTOR = "[data-testid='assistant-avatar']";

/**
 * The indices of the steps whose element is currently on screen. A brand-new account has no fields yet, so
 * the jump-to-field strip and the sidebar button do not exist; describing them anyway would teach the user
 * about things they cannot see. Steps without a target are always kept.
 */
function usableStepIndices(steps: TourCopy["steps"]): number[] {
  const usable = steps
    .map((item, index) => (item.target === null || visibleBox(item.target, 6) !== null ? index : -1))
    .filter((index) => index >= 0);
  // Never hand back an empty tour: if nothing measured, show everything rather than nothing.
  return usable.length > 0 ? usable : steps.map((_item, index) => index);
}

export function GuidedTour({ language }: Props) {
  const copy = TOUR[language];
  const [phase, setPhase] = useState<"invite" | "steps">("invite");
  const [step, setStep] = useState(0);
  const [closed, setClosed] = useState(false);
  const [hole, setHole] = useState<Box | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [cardH, setCardH] = useState(0);
  const cardRef = useRef<HTMLDivElement | null>(null);

  // Kept as an array of indices, so the filtered list below is plain data rather than a new array of objects
  // on every render (which the compiler cannot memoize).
  const [keep, setKeep] = useState<number[] | null>(null);
  const measured = useRef(false);

  const steps = keep ? copy.steps.filter((_item, index) => keep.includes(index)) : copy.steps;
  const total = steps.length;
  const current = steps.length > 0 ? steps[Math.min(step, steps.length - 1)] : undefined;
  const selector = phase === "invite" ? AVATAR_SELECTOR : current?.target ?? null;

  // The avatar is the anchor for the invitation: the bot speaks, in place, with the page blurred around it.
  // The measurement is a plain function invoked from the frame callback rather than memoized: it runs in a
  // requestAnimationFrame, so the state it sets is never a synchronous render from inside the effect.
  useEffect(() => {
    if (closed) return;
    let frame = 0;
    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setHole(visibleBox(selector, phase === "invite" ? HOLE_PAD : 6));
      // One-time availability pass: keep only the steps whose element is really on this screen.
      if (!measured.current) {
        measured.current = true;
        const usable = usableStepIndices(copy.steps);
        if (usable.length !== copy.steps.length) setKeep(usable);
      }
    };
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    run();
    window.addEventListener("resize", run);
    // Capture phase: the page scrolls in inner containers too (the chat log), and the hole has to follow.
    window.addEventListener("scroll", run, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", run);
      window.removeEventListener("scroll", run, true);
    };
  }, [selector, phase, copy.steps, closed]);

  const finish = useCallback(() => {
    setClosed(true);
    // Optimistic: the overlay closes immediately, the server call only records that it happened.
    void callApi("/api/v1/tour/complete", jsonInit("POST", {}));
  }, []);

  const advance = useCallback(() => {
    setStep((value) => {
      if (value + 1 >= total) {
        finish();
        return value;
      }
      return value + 1;
    });
  }, [finish, total]);

  const back = useCallback(() => setStep((value) => Math.max(0, value - 1)), []);

  // Keyboard: Escape always leaves, arrows move through the steps.
  useEffect(() => {
    if (closed) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
        return;
      }
      if (phase !== "steps") return;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        advance();
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        back();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closed, phase, finish, advance, back]);

  // Focus is taken once, on arrival, so the message is announced. Moving focus on every step would steal it
  // from a page the user is allowed to use at the same time.
  const focusTaken = useRef(false);
  useEffect(() => {
    if (closed || focusTaken.current) return;
    focusTaken.current = true;
    cardRef.current?.focus();
  }, [closed]);

  // Touching anything outside the tour means the user has taken over: close it rather than float on top of
  // whatever they just opened. Capture phase, so it wins before the page handles the click.
  useEffect(() => {
    if (closed) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.(TOUR_ROOT)) return;
      finish();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [closed, finish]);

  /**
   * The card has to fit on screen before it can be placed, otherwise a tall step (long text, narrow phone)
   * is positioned below a tall spotlit region and its buttons land past the bottom edge. Measured rather
   * than guessed: the first paint uses an estimate and corrects itself on the next frame.
   */
  useEffect(() => {
    const node = cardRef.current;
    if (!node || closed) return;
    const observer = new ResizeObserver(() => setCardH(Math.ceil(node.getBoundingClientRect().height)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [closed, phase, step]);

  if (closed) return null;

  // Fixed fallbacks until the effect measures the real window: reading window here would make the first
  // client render (1440x900) disagree with the server markup (1024x768) and trip React's hydration check.
  const vw = viewport.w || 1024;
  const vh = viewport.h || 768;
  const cardW = Math.min(CARD_MAX, vw - 32);
  const height = cardH || 190;
  const maxH = Math.max(160, vh - 24);

  /**
   * Placement order: below the hole, above it, beside it, and finally docked inside the viewport. The last
   * case is what phones hit on the chart step: the hole is taller than the screen allows, so the card is
   * pinned to the bottom edge where the buttons are always reachable.
   */
  let cardStyle: React.CSSProperties;
  const centre = clamp(vw / 2 - cardW / 2, 12, Math.max(12, vw - cardW - 12));
  if (!hole) {
    cardStyle = { left: centre, top: clamp(vh / 2 - height / 2, 12, Math.max(12, vh - height - 12)), width: cardW };
  } else {
    const belowTop = hole.top + hole.height + GAP;
    const aboveTop = hole.top - GAP - height;
    const roomBelow = vh - 12 - belowTop;
    const roomAbove = aboveTop - 12;
    const sideTop = clamp(hole.top, 12, Math.max(12, vh - height - 12));
    const roomRight = vw - 12 - (hole.left + hole.width + GAP);
    const roomLeft = hole.left - GAP - 12;

    if (roomBelow >= height) {
      cardStyle = { left: centre, top: belowTop, width: cardW };
    } else if (roomAbove >= height) {
      cardStyle = { left: centre, top: aboveTop, width: cardW };
    } else if (roomRight >= cardW) {
      cardStyle = { left: hole.left + hole.width + GAP, top: sideTop, width: cardW };
    } else if (roomLeft >= cardW) {
      cardStyle = { left: hole.left - GAP - cardW, top: sideTop, width: cardW };
    } else {
      // Docked: pinned to the bottom edge, full width on a phone.
      const dockedH = Math.min(height, maxH);
      cardStyle = { left: 12, top: Math.max(12, vh - 12 - dockedH), width: Math.min(vw - 24, CARD_MAX + 40) };
    }
  }

  const counter = copy.counter.replace("{current}", String(step + 1)).replace("{total}", String(total));
  const last = step + 1 >= total;

  return (
    // A labelled region, not an aria-modal dialog: the page underneath stays reachable. `pointer-events-none`
    // on the wrapper lets clicks travel through to the chart, the field list and the nav; the card and its
    // buttons opt back in below.
    <div className="pointer-events-none fixed inset-0 z-[60]" role="region" aria-label={copy.inviteTitle} data-tour-root>
      {/* Blur with a hole in it: four panes rather than one masked layer, which keeps the spotlit element
          sharp on every browser without relying on mask-composite support. */}
      <div className="tour-blur" style={{ ...BLUR, top: 0, left: 0, width: vw, height: hole ? clamp(hole.top, 0, vh) : vh }} />
      <div
        className="tour-blur"
        style={{ ...BLUR, top: hole ? clamp(hole.top + hole.height, 0, vh) : vh, left: 0, width: vw, height: hole ? clamp(vh - (hole.top + hole.height), 0, vh) : 0 }}
      />
      <div
        className="tour-blur"
        style={{ ...BLUR, top: hole ? clamp(hole.top, 0, vh) : 0, left: 0, width: hole ? clamp(hole.left, 0, vw) : 0, height: hole ? clamp(hole.height, 0, vh) : 0 }}
      />
      <div
        className="tour-blur"
        style={{
          ...BLUR,
          top: hole ? clamp(hole.top, 0, vh) : 0,
          left: hole ? clamp(hole.left + hole.width, 0, vw) : 0,
          width: hole ? clamp(vw - (hole.left + hole.width), 0, vw) : 0,
          height: hole ? clamp(hole.height, 0, vh) : 0,
        }}
      />

      {hole ? (
        <div
          aria-hidden="true"
          className="tour-ring"
          style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }}
        />
      ) : null}

      <div
        ref={cardRef}
        tabIndex={-1}
        className="tour-card pointer-events-auto fixed outline-none"
        style={cardStyle}
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          {/* The real avatar in the chat panel is spotlit and un-blurred for the invitation, so the message
              comes from that one. A second face inside the card, directly beside it, would read as two bots.
              On narrow screens the chat panel is hidden, the spotlight falls back to the card, and the face
              is drawn here. */}
          {phase === "invite" && hole ? null : <AssistantAvatar label={t("avatar.label")} />}
          <div className="min-w-0 flex-1">
            {phase === "invite" ? (
              <>
                <p className="font-display text-base font-semibold">{copy.inviteTitle}</p>
                <p className="mt-1 text-sm text-fg-muted">{copy.inviteBody}</p>
              </>
            ) : (
              <>
                <p className="text-[11px] font-medium uppercase tracking-wider text-fg-muted">{counter}</p>
                <p className="font-display text-base font-semibold">{current?.title}</p>
                <p className="mt-1 text-sm text-fg-muted">{current?.body}</p>
              </>
            )}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {phase === "invite" ? (
            <>
              <button type="button" className="tour-btn-primary sheen" onClick={() => setPhase("steps")}>{copy.inviteContinue}</button>
              <button type="button" className="tour-btn-ghost" onClick={finish}>{copy.inviteSkip}</button>
            </>
          ) : (
            <>
              <button type="button" className="tour-btn-primary sheen" onClick={advance}>{last ? copy.finish : copy.next}</button>
              {step > 0 ? <button type="button" className="tour-btn-ghost" onClick={back}>{copy.back}</button> : null}
              <button type="button" className="tour-btn-ghost ms-auto" onClick={finish}>{copy.skip}</button>
            </>
          )}
        </div>

        {phase === "steps" ? (
          <div className="mt-2.5 flex gap-1" aria-hidden="true">
            {steps.map((item, index) => (
              <span
                key={item.title}
                className={`h-1 flex-1 rounded-full transition-colors ${index <= step ? "bg-primary" : "bg-surface-inset"}`}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
