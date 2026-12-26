"use client";

import { useEffect } from "react";

export default function MarketingMotion() {
  useEffect(() => {
    const revealItems = Array.from(document.querySelectorAll<HTMLElement>(".landing-reveal"));
    const spotlightItems = Array.from(document.querySelectorAll<HTMLElement>("[data-spotlight]"));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || !("IntersectionObserver" in window)) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
    } else {
      document.documentElement.classList.add("landing-motion-ready");
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.12, rootMargin: "0px 0px -32px 0px" });

      revealItems.forEach((item) => observer.observe(item));
      spotlightItems.forEach((item) => {
        const handlePointerMove = (event: PointerEvent) => {
          if (event.pointerType === "touch") return;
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
        item.dataset.spotlightBound = "true";
      });

      return () => {
        observer.disconnect();
        spotlightItems.forEach((item) => {
          delete item.dataset.spotlightBound;
          delete item.dataset.pointerActive;
          item.removeAttribute("style");
        });
        document.documentElement.classList.remove("landing-motion-ready");
      };
    }

    spotlightItems.forEach((item) => {
      const handlePointerMove = (event: PointerEvent) => {
        if (event.pointerType === "touch") return;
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
      item.dataset.spotlightBound = "true";
    });

    return () => {
      spotlightItems.forEach((item) => {
        delete item.dataset.spotlightBound;
        delete item.dataset.pointerActive;
        item.removeAttribute("style");
      });
    };
  }, []);

  return null;
}
