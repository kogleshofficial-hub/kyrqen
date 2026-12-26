"use client";

import { useEffect } from "react";

export default function MarketingMotion() {
  useEffect(() => {
    const revealItems = Array.from(document.querySelectorAll<HTMLElement>(".landing-reveal"));
    const spotlightItems = Array.from(document.querySelectorAll<HTMLElement>("[data-spotlight]"));
    const controlSteps = Array.from(document.querySelectorAll<HTMLElement>("[data-control-step]"));
    const progressRail = document.querySelector<HTMLElement>(".landing-progress-rail");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let revealObserver: IntersectionObserver | null = null;
    let progressObserver: IntersectionObserver | null = null;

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

    if (progressRail && controlSteps.length && !reducedMotion && "IntersectionObserver" in window) {
      progressObserver = new IntersectionObserver((entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;

        const index = controlSteps.indexOf(visible.target as HTMLElement);
        if (index < 0) return;

        progressRail.style.setProperty("--control-progress", ((index + 1) / controlSteps.length * 100) + "%");
        progressRail.dataset.step = String(index + 1);
        controlSteps.forEach((item, itemIndex) => {
          item.dataset.progressState = itemIndex < index ? "complete" : itemIndex === index ? "current" : "upcoming";
        });
      }, { threshold: [0.15, 0.35, 0.6], rootMargin: "-25% 0px -35% 0px" });

      controlSteps.forEach((item) => progressObserver?.observe(item));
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
      progressObserver?.disconnect();
      spotlightCleanups.forEach((cleanup) => cleanup());
      document.documentElement.classList.remove("landing-motion-ready");
    };
  }, []);

  return null;
}
