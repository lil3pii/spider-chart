// Tick glyphs for the daily-tasks checkbox and the Settings preview. Everything here is hand-drawn SVG
// or CSS — never emoji — so each mark keeps the theme's colours and animates as vector art. The CSS
// (box skin per style, hidden/checked states, the one-shot animations) lives in globals.css under
// "Tick mark styles"; the per-row animation trigger is the `.task-fresh` class.
import type { TaskTickStyle } from "@/contracts/account";

export type { TaskTickStyle };

/**
 * One glyph per tick style. `check` is the original stroke that draws itself in; the rest are little
 * scenes that land on the task box: a popcorn bucket, a heart, a bat, a spider on a thread, a blade
 * slash and a bomb with a burning fuse.
 */
export function TickGlyph({ style }: { style: TaskTickStyle }) {
  switch (style) {
    case "check":
      return (
        <svg className="task-check-mark tick-glyph tick-check" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12.8 L10 17.5 L19 6.8" />
        </svg>
      );
    case "popcorn":
      return (
        <svg className="tick-glyph tick-popcorn" viewBox="0 0 32 32" aria-hidden="true">
          <g className="pop-kernels">
            <g className="pop-kernel k1">
              <circle cx="11.2" cy="9.5" r="2.3" />
              <circle cx="13.4" cy="8.4" r="2.6" />
              <circle cx="15.0" cy="10.0" r="2.0" />
              <circle cx="13.1" cy="9.7" r="0.95" className="pop-butter" />
            </g>
            <g className="pop-kernel k2">
              <circle cx="16.4" cy="8.3" r="2.7" />
              <circle cx="18.9" cy="7.2" r="2.9" />
              <circle cx="20.7" cy="9.0" r="2.4" />
              <circle cx="18.3" cy="9.6" r="2.3" />
              <circle cx="18.5" cy="8.0" r="1.05" className="pop-butter" />
            </g>
            <g className="pop-kernel k3">
              <circle cx="22.4" cy="9.8" r="2.1" />
              <circle cx="24.2" cy="9.0" r="2.3" />
              <circle cx="24.0" cy="10.9" r="1.7" />
              <circle cx="23.4" cy="9.7" r="0.8" className="pop-butter" />
            </g>
          </g>
          <g className="pop-bucket">
            <path className="pop-bucket-body" d="M8.2 12.4 L23.8 12.4 L21.4 28.0 Q21.3 29 20.4 29 L11.6 29 Q10.7 29 10.6 28.0 Z" />
            <path className="pop-stripe" d="M11.0 12.8 L13.0 12.8 L13.8 28.7 L12.3 28.7 Z" />
            <path className="pop-stripe" d="M14.9 12.8 L17.1 12.8 L17.0 28.7 L15.0 28.7 Z" />
            <path className="pop-stripe" d="M19.0 12.8 L21.0 12.8 L19.6 28.7 L18.2 28.7 Z" />
            <rect className="pop-rim" x="7.5" y="11.1" width="17" height="2.5" rx="1.25" />
          </g>
        </svg>
      );
    case "heart":
      return (
        <svg className="tick-glyph tick-heart" viewBox="0 0 24 24" aria-hidden="true">
          <path
            className="tick-heart-body"
            d="M12 20.9 C12 20.9 3.9 15.7 3.9 9.7 C3.9 6.6 6.2 4.2 9 4.2 C10.4 4.2 11.4 4.75 12 5.65 C12.6 4.75 13.6 4.2 15 4.2 C17.8 4.2 20.1 6.6 20.1 9.7 C20.1 15.7 12 20.9 12 20.9 Z"
          />
          <path className="tick-heart-shine" d="M7.9 8.2 C8.5 7.0 9.7 6.5 10.7 6.85" />
        </svg>
      );
    case "bat":
      return (
        <svg className="tick-glyph tick-bat" viewBox="0 0 32 32" aria-hidden="true">
          <g className="bat-wings">
            <path
              className="bat-wing"
              d="M15.0 13.6 C12.8 11.0 9.4 9.6 5.4 10.0 L2.2 7.4 L4.0 11.4 C2.8 12.2 2.0 13.4 1.6 15.0 C3.6 14.6 5.4 14.9 6.8 16.0 C8.2 15.4 9.9 15.7 11.2 16.8 C12.6 16.5 13.9 16.0 15.0 15.2 Z"
            />
            <path
              className="bat-wing"
              transform="translate(32 0) scale(-1 1)"
              d="M15.0 13.6 C12.8 11.0 9.4 9.6 5.4 10.0 L2.2 7.4 L4.0 11.4 C2.8 12.2 2.0 13.4 1.6 15.0 C3.6 14.6 5.4 14.9 6.8 16.0 C8.2 15.4 9.9 15.7 11.2 16.8 C12.6 16.5 13.9 16.0 15.0 15.2 Z"
            />
          </g>
          <path className="bat-ears" d="M14.5 10.6 L13.7 6.8 L15.9 9.5 Z M17.5 10.6 L18.3 6.8 L16.1 9.5 Z" />
          <circle className="bat-head" cx="16" cy="11.6" r="2.35" />
          <ellipse className="bat-body" cx="16" cy="15.9" rx="2.55" ry="4.1" />
          <circle className="bat-eye" cx="15.15" cy="11.7" r="0.5" />
          <circle className="bat-eye" cx="16.85" cy="11.7" r="0.5" />
        </svg>
      );
    case "spider":
      return (
        <svg className="tick-glyph tick-spider" viewBox="0 0 32 32" aria-hidden="true">
          <g className="spider-legs">
            <path d="M14.4 14.2 L11.2 11.7 L9.4 7.9" />
            <path d="M13.8 15.4 L8.9 13.5 L5.7 10.4" />
            <path d="M13.9 16.8 L8.7 17.7 L6.0 20.8" />
            <path d="M14.6 18.2 L11.4 20.7 L9.7 24.8" />
            <g transform="translate(32 0) scale(-1 1)">
              <path d="M14.4 14.2 L11.2 11.7 L9.4 7.9" />
              <path d="M13.8 15.4 L8.9 13.5 L5.7 10.4" />
              <path d="M13.9 16.8 L8.7 17.7 L6.0 20.8" />
              <path d="M14.6 18.2 L11.4 20.7 L9.7 24.8" />
            </g>
          </g>
          <line className="spider-thread" x1="16" y1="0.4" x2="16" y2="11.2" />
          <ellipse className="spider-abdomen" cx="16" cy="20.4" rx="3.25" ry="4.1" />
          <ellipse className="spider-shine" cx="15.0" cy="19.1" rx="0.9" ry="1.5" />
          <circle className="spider-head" cx="16" cy="15.0" r="2.35" />
        </svg>
      );
    case "slash":
      return (
        <svg className="tick-glyph tick-slash" viewBox="0 0 24 24" aria-hidden="true">
          <path className="tick-slash-glint" d="M8.4 21.5 L21.5 8.4" />
          <path className="tick-slash-line" d="M4.4 19.6 L19.6 4.4" />
        </svg>
      );
    case "bomb":
      return (
        <svg className="tick-glyph tick-bomb" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="bomb-body" cx="10.5" cy="14.7" r="6.5" />
          <path className="bomb-rim" d="M6.6 10.7 A 5.9 5.9 0 0 1 11.3 8.9" />
          <rect className="bomb-cap" x="14.1" y="6.4" width="4.4" height="3.1" rx="1.1" transform="rotate(38 16.3 7.95)" />
          <path className="bomb-fuse" d="M18.3 6.9 C20.5 5.2 21.4 3.6 20.7 1.9" />
          <g className="bomb-spark">
            <circle className="bomb-glow" cx="20.7" cy="1.9" r="1.9" />
            <path className="bomb-star" d="M20.7 0.1 L21.25 1.35 L22.5 1.9 L21.25 2.45 L20.7 3.7 L20.15 2.45 L18.9 1.9 L20.15 1.35 Z" />
          </g>
        </svg>
      );
  }
}
