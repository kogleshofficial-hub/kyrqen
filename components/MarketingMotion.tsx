"use client";

import { useEffect } from "react";

export default function MarketingMotion() {
  useEffect(() => {
    const revealItems = Array.from(document.querySelectorAll<HTMLElement>(".landing-reveal"));
    const spotlightItems = Array.from(document.querySelectorAll<HTMLElement>("[data-spotlight]"));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let revealObserver: IntersectionObserver | null = null;

    if (reducedMotion || !("IntersectionObserver" in window)) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
    } else {
      document.documentElement.classList.add("landing-motion-ready");
      revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          revealObserver?.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -32px 0px" });

      revealItems.forEach((item) => revealObserver?.observe(item));
    }

    const spotlightCleanups = spotlightItems.map((item) => {
      const handlePointerMove = (event: PointerEvent) => {
        if (event.pointerType === "touch" || event.pointerType === "pen") return;
        const bounds = item.getBoundingClientRect();
        item.style.setProperty("--pointer-x", (event.clientX - bounds.left) + "px");
        item.style.setProperty("--pointer-y", (event.clientY - bounds.top) + "px");
        item.dataset.pointerActive = "true";
      };
      const handlePointerLeave = () => {
        delete item.dataset.pointerActive;
      };

      item.addEventListener("pointermove", handlePointerMove, { passive: true });
      item.addEventListener("pointerleave", handlePointerLeave, { passive: true });

      return () => {
        item.removeEventListener("pointermove", handlePointerMove);
        item.removeEventListener("pointerleave", handlePointerLeave);
        delete item.dataset.pointerActive;
        item.style.removeProperty("--pointer-x");
        item.style.removeProperty("--pointer-y");
      };
    });

    return () => {
      revealObserver?.disconnect();
      spotlightCleanups.forEach((cleanup) => cleanup());
      document.documentElement.classList.remove("landing-motion-ready");
    };
  }, []);

  return null;
}
