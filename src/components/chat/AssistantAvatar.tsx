"use client";
// The assistant's face. The tracking has to be unmistakable, so the design leans on the things the eye
// actually reads as "looking at me": a large white sclera, a dark pupil that travels across it, and a
// specular highlight that follows the pupil. A tiny 1.6px nudge inside a dark socket is invisible at
// this size — a pupil that sweeps most of an 11px eye is not.
//
// Every enabled state is complete on its own: with no pointer (touch, reduced motion, server render) the
// pupils rest at a slight downward-left focus, which reads as attentive rather than broken.
import { useEffect, useRef, useState } from "react";

/** How far a pupil may travel inside its socket, in px. Most of the eye: that is the point. */
const TRAVEL = 3.4;

export function AssistantAvatar({ label }: { label: string }) {
  const [look, setLook] = useState({ x: 0, y: 0.35 });
  const [blink, setBlink] = useState(false);
  const frame = useRef<number | null>(null);
  const target = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fine.matches || reduced.matches) return;

    // The gaze is computed from the avatar itself, not the viewport centre: a face tracks a thing that
    // is near it far more strongly than one far away, and the pointer is usually near the chat column.
    const faceRef = { x: 0, y: 0 };

    const onMove = (event: PointerEvent) => {
      const root = document.querySelector<HTMLElement>("[data-testid='assistant-avatar']");
      const rect = root?.getBoundingClientRect();
      if (rect) {
        faceRef.x = rect.left + rect.width / 2;
        faceRef.y = rect.top + rect.height / 2;
      }
      // Normalising by a short radius makes the pupils hit the edge of the eye quickly and then stop
      // there, which is how a real eye behaves.
      const radius = 260;
      const dx = (event.clientX - faceRef.x) / radius;
      const dy = (event.clientY - faceRef.y) / radius;
      const length = Math.hypot(dx, dy) || 1;
      const clamp = Math.min(1, length);
      target.current = { x: (dx / length) * clamp, y: (dy / length) * clamp };

      if (frame.current === null) {
        frame.current = requestAnimationFrame(() => {
          frame.current = null;
          setLook(target.current);
        });
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, []);

  // A slow, shallow blink: it is what makes the face read as alive rather than as two dots.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timeout: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timeout = setTimeout(() => {
        setBlink(true);
        setTimeout(() => setBlink(false), 130);
        schedule();
      }, 3600 + Math.random() * 2600);
    };
    schedule();
    return () => clearTimeout(timeout);
  }, []);

  const pupil = { transform: `translate(calc(${look.x} * ${TRAVEL}px), calc(${look.y} * ${TRAVEL}px))` };
  const highlight = { transform: `translate(calc(${look.x} * ${TRAVEL}px), calc(${look.y} * ${TRAVEL}px))` };

  return (
    <div className="avatar" role="img" aria-label={label} data-testid="assistant-avatar" data-gaze={`${look.x.toFixed(2)},${look.y.toFixed(2)}`}>
      <div className="avatar-face" aria-hidden="true">
        <span className={`avatar-eye ${blink ? "is-blinking" : ""}`}>
          <span className="avatar-pupil" style={pupil}>
            <span className="avatar-glint" style={highlight} />
          </span>
        </span>
        <span className={`avatar-eye ${blink ? "is-blinking" : ""}`}>
          <span className="avatar-pupil" style={pupil}>
            <span className="avatar-glint" style={highlight} />
          </span>
        </span>
      </div>
    </div>
  );
}
