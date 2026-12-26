"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type NavigationCommand = {
  label: string;
  description: string;
  keywords: string;
  targetId?: string;
  href?: string;
};

const COMMANDS: NavigationCommand[] = [
  {
    label: "Live X-Ray Sandbox",
    description: "Open the interactive freight-packet demonstration",
    keywords: "demo sample packet ocean air container shipment",
    targetId: "interactive-demo"
  },
  {
    label: "ISO 6346 Check-Digit Tool",
    description: "Check a container identifier and its check digit",
    keywords: "container number code validation digit",
    targetId: "iso-6346-tester"
  },
  {
    label: "Human Approval Gate",
    description: "See where the authorised human decision happens",
    keywords: "review approval operator simulation governance",
    targetId: "approval-simulator"
  },
  {
    label: "ROI & Demurrage Calculator",
    description: "Model operational exposure using your own assumptions",
    keywords: "roi margin savings demurrage detention customs hold cost risk",
    targetId: "roi-calculator"
  },
  {
    label: "Workload Calculator",
    description: "Model the time spent on manual packet reviews",
    keywords: "hours workload calculator volume minutes",
    targetId: "workload-calculator"
  },
  {
    label: "Tenant Security",
    description: "Review organisation access and governance boundaries",
    keywords: "security rls privacy access tenant",
    targetId: "security"
  },
  {
    label: "Create Free Workspace",
    description: "Create a free Kyrqen beta workspace",
    keywords: "register account workspace get started",
    href: "/signup"
  }
];

export default function MarketingCommandPalette() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const filteredCommands = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return COMMANDS;

    return COMMANDS.filter((command) =>
      [command.label, command.description, command.keywords]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [query]);

  const closePalette = useCallback(() => {
    setIsOpen(false);
    setQuery("");
    setActiveIndex(0);
    window.requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  }, []);

  const selectCommand = useCallback((command: NavigationCommand) => {
    setIsOpen(false);
    setQuery("");
    setActiveIndex(0);

    if (command.href) {
      router.push(command.href);
      return;
    }

    if (!command.targetId) return;
    window.requestAnimationFrame(() => {
      const target = document.getElementById(command.targetId!);
      if (!target) {
        triggerRef.current?.focus({ preventScroll: true });
        return;
      }

      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "start"
      });
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    });
  }, [router]);

  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isQuickJump = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k";
      if (isQuickJump) {
        event.preventDefault();
        setIsOpen(true);
        setQuery("");
        setActiveIndex(0);
        return;
      }

      if (!isOpen) return;

      if (event.key === "Escape") {
        event.preventDefault();
        closePalette();
        return;
      }

      if (event.key === "ArrowDown" && filteredCommands.length > 0) {
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % filteredCommands.length);
        return;
      }

      if (event.key === "ArrowUp" && filteredCommands.length > 0) {
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + filteredCommands.length) % filteredCommands.length);
        return;
      }

      if (event.key === "Enter" && filteredCommands[activeIndex]) {
        event.preventDefault();
        selectCommand(filteredCommands[activeIndex]);
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((element) => element.offsetParent !== null);

        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeIndex, closePalette, filteredCommands, isOpen, selectCommand]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="marketing-command-trigger"
        onClick={() => {
          setIsOpen(true);
          setQuery("");
          setActiveIndex(0);
        }}
        aria-label="Open quick navigation"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-keyshortcuts="Meta+K Control+K"
        aria-controls="marketing-command-dialog"
      >
        <span>Quick jump</span>
        <kbd aria-hidden="true">⌘K</kbd>
      </button>

      {isOpen ? (
        <div
          className="marketing-command-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePalette();
          }}
        >
          <div
            ref={dialogRef}
            className="marketing-command-dialog"
            id="marketing-command-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="marketing-command-title"
            aria-describedby="marketing-command-hint"
          >
            <div className="marketing-command-heading">
              <div>
                <span className="marketing-command-eyebrow">KYRQEN / QUICK NAVIGATION</span>
                <h2 id="marketing-command-title">Where do you want to go?</h2>
              </div>
              <button type="button" onClick={closePalette} aria-label="Close quick navigation">ESC</button>
            </div>

            <label className="marketing-command-search-label" htmlFor="marketing-command-search">
              Search destinations
            </label>
            <input
              ref={inputRef}
              id="marketing-command-search"
              className="marketing-command-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              placeholder="Try “container”, “approval” or “security”…"
              autoComplete="off"
              spellCheck={false}
              aria-controls="marketing-command-results"
            />

            <div className="marketing-command-results" id="marketing-command-results" aria-label="Navigation destinations">
              {filteredCommands.length > 0 ? filteredCommands.map((command, index) => (
                <button
                  type="button"
                  key={command.label}
                  className={index === activeIndex ? "is-active" : ""}
                  aria-current={index === activeIndex ? "true" : undefined}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectCommand(command)}
                >
                  <span className="marketing-command-result-icon" aria-hidden="true">
                    {command.href ? "↗" : "⌁"}
                  </span>
                  <span className="marketing-command-result-copy">
                    <strong>{command.label}</strong>
                    <small>{command.description}</small>
                  </span>
                  <kbd>{index === activeIndex ? "↵" : "↗"}</kbd>
                </button>
              )) : (
                <p className="marketing-command-empty" role="status">No matching destinations. Try a different search.</p>
              )}
            </div>

            <div className="marketing-command-footer" id="marketing-command-hint">
              <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
              <span><kbd>↵</kbd> Open destination</span>
              <span><kbd>esc</kbd> Close</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
