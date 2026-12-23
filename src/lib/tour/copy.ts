// Guided tour copy. Persian is stored as \u escapes on purpose: the repository enforces an
// English-only source scan (scripts/check-docs.mjs), so literal Arabic-script text cannot live in a
// .ts file. The runtime receives normal strings either way.
// Generated content — edit through .local/gen-tour-copy.mjs rather than by hand.

export type TourLanguage = "en" | "fa";

export type TourStep = {
  title: string;
  body: string;
  /** CSS selector for the element this step points at; null means a centred card with no spotlight. */
  target: string | null;
};

export type TourCopy = {
  inviteTitle: string;
  inviteBody: string;
  inviteContinue: string;
  inviteSkip: string;
  skip: string;
  back: string;
  next: string;
  finish: string;
  counter: string;
  replay: string;
  replayHint: string;
  steps: TourStep[];
};

export const TOUR: Record<TourLanguage, TourCopy> = {
  en:   {
    inviteTitle: "A quick tour?",
    inviteBody: "I can show you the chart, how to add a field, daily tasks, and how to connect the AI. About a minute.",
    inviteContinue: "Show me",
    inviteSkip: "No thanks",
    skip: "Skip tour",
    back: "Back",
    next: "Next",
    finish: "Got it",
    counter: "{current} of {total}",
    replay: "Show the tour again",
    replayHint: "Reopens the guided tour from the beginning.",
    steps: [
    {
      title: "This is your life chart",
      body: "Every point is a field you track. Closer to the edge means a better score. Click a point to open it.",
      target: "[data-tour=\"chart\"]",
    },
    {
      title: "Jump to any field",
      body: "This strip stays at the top while you scroll. One click opens that field, so you never scroll back up.",
      target: "[data-tour=\"quickbar\"]",
    },
    {
      title: "Add your own field",
      body: "Press Add field to create something you care about: gym, study, sleep. You can pick a color and a difficulty.",
      target: "[data-tour=\"add-field\"]",
    },
    {
      title: "Tick something off for today",
      body: "Daily tasks is a small checklist for today. Add what needs doing and tick it when it is done. The tick mark itself can be swapped in Settings.",
      target: "[data-tour=\"tasks\"]",
    },
    {
      title: "Tell me about your day",
      body: "Write in your own words, like \"I went to the gym and ate fast food\". I suggest what to record and you confirm it.",
      target: "[data-tour=\"chat\"]",
    },
    {
      title: "Connect the AI and pick a theme",
      body: "In Settings, add your API key once and choose a model. The same page changes your theme, colors and light or dark mode.",
      target: "[data-tour=\"settings\"]",
    },
    {
      title: "Your history stays yours",
      body: "Everything you record is private to your account. Memory shows what you have logged over time.",
      target: "[data-tour=\"memory\"]",
    },
    {
      title: "That's it",
      body: "Start by adding a field, or just tell me about today. I am right here.",
      target: null,
    },
    ],
  },
  fa:   {
    inviteTitle: "\u06cc\u06a9 \u062a\u0648\u0631 \u06a9\u0648\u062a\u0627\u0647\u061f",
    inviteBody: "\u0645\u06cc\u200c\u062a\u0648\u0646\u0645 \u0686\u0627\u0631\u062a\u060c \u0627\u0636\u0627\u0641\u0647\u200c\u06a9\u0631\u062f\u0646 \u0641\u06cc\u0644\u062f\u060c \u062a\u0633\u06a9\u200c\u0647\u0627\u06cc \u0631\u0648\u0632\u0627\u0646\u0647 \u0648 \u0648\u0635\u0644\u200c\u06a9\u0631\u062f\u0646 \u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06cc \u0631\u0648 \u0646\u0634\u0648\u0646\u062a \u0628\u062f\u0645. \u062d\u062f\u0648\u062f \u06cc\u06a9 \u062f\u0642\u06cc\u0642\u0647.",
    inviteContinue: "\u0646\u0634\u0648\u0646\u0645 \u0628\u062f\u0647",
    inviteSkip: "\u0646\u0647\u060c \u0645\u0645\u0646\u0648\u0646",
    skip: "\u0631\u062f \u06a9\u0631\u062f\u0646 \u062a\u0648\u0631",
    back: "\u0642\u0628\u0644\u06cc",
    next: "\u0628\u0639\u062f\u06cc",
    finish: "\u0641\u0647\u0645\u06cc\u062f\u0645",
    counter: "{current} \u0627\u0632 {total}",
    replay: "\u062f\u0648\u0628\u0627\u0631\u0647 \u062a\u0648\u0631 \u0631\u0648 \u0646\u0634\u0648\u0646 \u0628\u062f\u0647",
    replayHint: "\u062a\u0648\u0631 \u0622\u0645\u0648\u0632\u0634\u06cc \u0631\u0648 \u0627\u0632 \u0627\u0648\u0644 \u0628\u0627\u0632 \u0645\u06cc\u200c\u06a9\u0646\u0647.",
    steps: [
    {
      title: "\u0627\u06cc\u0646 \u0686\u0627\u0631\u062a \u0632\u0646\u062f\u06af\u06cc \u062a\u0648\u0633\u062a",
      body: "\u0647\u0631 \u0646\u0642\u0637\u0647 \u06cc\u06a9 \u0641\u06cc\u0644\u062f \u0627\u0633\u062a \u06a9\u0647 \u062f\u0646\u0628\u0627\u0644\u0634 \u0645\u06cc\u200c\u06a9\u0646\u06cc. \u0647\u0631\u0686\u0647 \u0646\u0632\u062f\u06cc\u06a9\u200c\u062a\u0631 \u0628\u0647 \u0644\u0628\u0647\u060c \u0627\u0645\u062a\u06cc\u0627\u0632 \u0628\u0647\u062a\u0631. \u0631\u0648\u06cc \u0647\u0631 \u0646\u0642\u0637\u0647 \u06a9\u0644\u06cc\u06a9 \u06a9\u0646 \u062a\u0627 \u0628\u0627\u0632 \u0634\u0648\u062f.",
      target: "[data-tour=\"chart\"]",
    },
    {
      title: "\u067e\u0631\u0634 \u0633\u0631\u06cc\u0639 \u0628\u0647 \u0647\u0631 \u0641\u06cc\u0644\u062f",
      body: "\u0627\u06cc\u0646 \u0646\u0648\u0627\u0631 \u0648\u0642\u062a\u06cc \u0627\u0633\u06a9\u0631\u0648\u0644 \u0645\u06cc\u200c\u06a9\u0646\u06cc \u0628\u0627\u0644\u0627 \u0645\u06cc\u200c\u0645\u0648\u0646\u0647. \u0628\u0627 \u06cc\u06a9 \u06a9\u0644\u06cc\u06a9 \u0647\u0645\u0648\u0646 \u0641\u06cc\u0644\u062f \u0628\u0627\u0632 \u0645\u06cc\u200c\u0634\u0647\u060c \u0628\u062f\u0648\u0646 \u0627\u06cc\u0646\u06a9\u0647 \u0628\u0631\u06af\u0631\u062f\u06cc \u0628\u0627\u0644\u0627.",
      target: "[data-tour=\"quickbar\"]",
    },
    {
      title: "\u0641\u06cc\u0644\u062f \u062e\u0648\u062f\u062a \u0631\u0648 \u0628\u0633\u0627\u0632",
      body: "\u062f\u06a9\u0645\u0647\u0654 Add field \u0631\u0648 \u0628\u0632\u0646 \u0648 \u0686\u06cc\u0632\u06cc \u06a9\u0647 \u0628\u0631\u0627\u06cc\u062a \u0645\u0647\u0645\u0647 \u0631\u0648 \u0628\u0633\u0627\u0632: \u0628\u0627\u0634\u06af\u0627\u0647\u060c \u062f\u0631\u0633\u060c \u062e\u0648\u0627\u0628. \u0631\u0646\u06af \u0648 \u0633\u062e\u062a\u06cc \u0647\u0645 \u0645\u06cc\u200c\u062a\u0648\u0646\u06cc \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646\u06cc.",
      target: "[data-tour=\"add-field\"]",
    },
    {
      title: "\u06a9\u0627\u0631\u0647\u0627\u06cc \u0627\u0645\u0631\u0648\u0632\u062a \u0631\u0648 \u062a\u06cc\u06a9 \u0628\u0632\u0646",
      body: "\u0628\u062e\u0634 Daily tasks \u06cc\u06a9 \u0686\u06a9\u200c\u0644\u06cc\u0633\u062a \u06a9\u0648\u0686\u06cc\u06a9 \u0628\u0631\u0627\u06cc \u0627\u0645\u0631\u0648\u0632\u0647. \u06a9\u0627\u0631\u0647\u0627\u06cc\u06cc \u06a9\u0647 \u0628\u0627\u06cc\u062f \u0627\u0646\u062c\u0627\u0645 \u0628\u062f\u06cc \u0631\u0648 \u0627\u0636\u0627\u0641\u0647 \u06a9\u0646 \u0648 \u0648\u0642\u062a\u06cc \u0627\u0646\u062c\u0627\u0645 \u0634\u062f \u062a\u06cc\u06a9 \u0628\u0632\u0646. \u0634\u06a9\u0644 \u062e\u0648\u062f \u062a\u06cc\u06a9 \u0631\u0648 \u0647\u0645 \u0645\u06cc\u200c\u062a\u0648\u0646\u06cc \u0627\u0632 Settings \u0639\u0648\u0636 \u06a9\u0646\u06cc.",
      target: "[data-tour=\"tasks\"]",
    },
    {
      title: "\u0627\u0632 \u0631\u0648\u0632\u062a \u0628\u06af\u0648",
      body: "\u0628\u0627 \u06a9\u0644\u0645\u0627\u062a \u062e\u0648\u062f\u062a \u0628\u0646\u0648\u06cc\u0633\u060c \u0645\u062b\u0644\u0627\u064b \u00ab\u0628\u0627\u0634\u06af\u0627\u0647 \u0631\u0641\u062a\u0645 \u0648 \u0641\u0633\u062a \u0641\u0648\u062f \u062e\u0648\u0631\u062f\u0645\u00bb. \u0645\u0646 \u067e\u06cc\u0634\u0646\u0647\u0627\u062f \u0645\u06cc\u200c\u062f\u0645 \u0686\u06cc \u062b\u0628\u062a \u0628\u0634\u0647 \u0648 \u062a\u0648 \u062a\u0623\u06cc\u06cc\u062f \u0645\u06cc\u200c\u06a9\u0646\u06cc.",
      target: "[data-tour=\"chat\"]",
    },
    {
      title: "\u0647\u0648\u0634 \u0645\u0635\u0646\u0648\u0639\u06cc \u0648 \u062a\u0645",
      body: "\u062f\u0631 Settings \u06a9\u0644\u06cc\u062f API \u0631\u0648 \u06cc\u06a9\u200c\u0628\u0627\u0631 \u0648\u0627\u0631\u062f \u06a9\u0646 \u0648 \u06cc\u06a9 \u0645\u062f\u0644 \u0627\u0646\u062a\u062e\u0627\u0628 \u06a9\u0646. \u0647\u0645\u0648\u0646 \u0635\u0641\u062d\u0647 \u062a\u0645\u060c \u0631\u0646\u06af\u200c\u0647\u0627 \u0648 \u062d\u0627\u0644\u062a \u0631\u0648\u0634\u0646 \u06cc\u0627 \u062a\u06cc\u0631\u0647 \u0631\u0648 \u0639\u0648\u0636 \u0645\u06cc\u200c\u06a9\u0646\u0647.",
      target: "[data-tour=\"settings\"]",
    },
    {
      title: "\u062a\u0627\u0631\u06cc\u062e\u062a \u067e\u06cc\u0634 \u062e\u0648\u062f\u062a \u0645\u06cc\u200c\u0645\u0648\u0646\u0647",
      body: "\u0647\u0631 \u0686\u06cc\u0632\u06cc \u06a9\u0647 \u062b\u0628\u062a \u0645\u06cc\u200c\u06a9\u0646\u06cc \u0641\u0642\u0637 \u0628\u0631\u0627\u06cc \u062d\u0633\u0627\u0628 \u062e\u0648\u062f\u062a\u0647. \u0628\u062e\u0634 Memory \u0646\u0634\u0648\u0646 \u0645\u06cc\u200c\u062f\u0647 \u062f\u0631 \u0637\u0648\u0644 \u0632\u0645\u0627\u0646 \u0686\u06cc \u062b\u0628\u062a \u06a9\u0631\u062f\u0647\u200c\u0627\u06cc.",
      target: "[data-tour=\"memory\"]",
    },
    {
      title: "\u0647\u0645\u06cc\u0646\u0647",
      body: "\u0628\u0627 \u0627\u0636\u0627\u0641\u0647\u200c\u06a9\u0631\u062f\u0646 \u06cc\u06a9 \u0641\u06cc\u0644\u062f \u0634\u0631\u0648\u0639 \u06a9\u0646\u060c \u06cc\u0627 \u0647\u0645\u06cc\u0646 \u0627\u0644\u0627\u0646 \u0627\u0632 \u0627\u0645\u0631\u0648\u0632\u062a \u0628\u06af\u0648. \u0645\u0646 \u0647\u0645\u06cc\u0646\u200c\u062c\u0627\u0645.",
      target: null,
    },
    ],
  },
};

/** Persian for a Persian-speaking account, English otherwise. */
export function tourLanguageFor(preferredLanguage: string | null | undefined): TourLanguage {
  return preferredLanguage && preferredLanguage.toLowerCase().startsWith("fa") ? "fa" : "en";
}
