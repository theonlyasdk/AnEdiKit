import * as React from "react";

export function updateScrollFadeMask(
  scroller: HTMLElement | null,
  target: HTMLElement | null = scroller,
) {
  if (!scroller || !target) return;
  const { scrollTop, scrollHeight, clientHeight } = scroller;
  const canScroll = scrollHeight > clientHeight + 1;
  const topFade = canScroll && scrollTop > 2 ? "14px" : "0px";
  const bottomFade =
    canScroll && scrollTop + clientHeight < scrollHeight - 2 ? "24px" : "0px";
  target.style.setProperty("--fade-top", topFade);
  target.style.setProperty("--fade-bottom", bottomFade);
}

export function useScrollFade(
  enabled: boolean,
  scrollerRef: React.RefObject<HTMLElement | null>,
  targetRef: React.RefObject<HTMLElement | null> = scrollerRef,
) {
  React.useEffect(() => {
    if (!enabled) return;
    const scroller = scrollerRef.current;
    const target = targetRef.current ?? scroller;
    if (!scroller || !target) return;

    const sync = () => updateScrollFadeMask(scroller, target);
    sync();

    scroller.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(scroller);
    if (scroller.firstElementChild) {
      ro.observe(scroller.firstElementChild);
    }

    const mo = new MutationObserver(sync);
    mo.observe(scroller, { childList: true, subtree: true });

    return () => {
      scroller.removeEventListener("scroll", sync);
      ro.disconnect();
      mo.disconnect();
    };
  }, [enabled, scrollerRef, targetRef]);
}
