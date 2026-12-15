import { useEffect, type RefObject } from "react";

/**
 * Keeps `--bar-height` as tall as the button bar (#29), for the room App.css
 * keeps below what's scrolled into view on the page. The bar stays at the
 * bottom of the screen, and with the keyboard in it after an answer it's
 * tall, so an answer reached with Tab would otherwise stop under it. Its
 * height changes with the screen, the text size and the answer, so it's
 * measured, not fixed.
 */
export function useScrollRoomForBar(bar: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      const { height } = element.getBoundingClientRect();
      root.style.setProperty("--bar-height", `${height}px`);
      // The bar grows when the keyboard joins it at an answer. An answer
      // given with the keyboard keeps its focus, and could now be under the
      // bar: it's scrolled just clear of it. Not one tapped or clicked,
      // which shows no focus: the page doesn't move under a finger.
      const focused = document.activeElement;
      if (
        focused instanceof HTMLElement &&
        !element.contains(focused) &&
        focused.matches(":focus-visible")
      ) {
        focused.scrollIntoView({ block: "nearest" });
      }
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--bar-height");
    };
  }, [bar]);
}
