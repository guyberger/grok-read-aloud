(function (ns) {
  "use strict";

  /**
   * Who the view belongs to while a page is being read.
   *
   * Scrolling to keep up with the voice is most of what makes a read
   * hands-free: the page moves itself and the spoken word stays in front of
   * you. It is also, the moment you reach for the wheel, the one thing between
   * you and the rest of the page — the figure being described, the footnote,
   * the paragraph you want to see again — because the next word lands a
   * fraction of a second later and takes the view straight back. A reader that
   * cannot be scrolled away from is a reader you have to pause to look at
   * anything.
   *
   * So the view is the listener's from the moment they scroll it themselves,
   * and the read carries on without it: the highlight still walks the words,
   * the audio still plays, nothing moves under their hands. It is the read's
   * again when the spoken word is back in the band a following read keeps it
   * in — scrolling back to where the voice is can only be a request to follow
   * it again — or when the listener names a place in the text themselves, by
   * starting a read, clicking or stepping to a sentence, or pressing play.
   *
   * Nothing here touches the view. The decision belongs here and the scrolling
   * stays in `highlight.js`, which is also where the band is measured.
   */

  /** The keys that scroll a document, so a press of one is a listener doing it. */
  const SCROLL_KEYS = new Set([
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    " ",
    "Spacebar",
  ]);

  /** Where those keys move a caret or a value instead of the page. */
  const TYPED_INTO = new Set(["INPUT", "TEXTAREA", "SELECT"]);

  /** Whether this key press was aimed at the document rather than at a field. */
  function scrollsTheDocument(event) {
    if (!SCROLL_KEYS.has(event?.key)) return false;
    const target = event.target ?? null;
    if (target?.isContentEditable) return false;
    return !TYPED_INTO.has(String(target?.tagName ?? "").toUpperCase());
  }

  function createFollow() {
    let following = true;

    const follow = {
      /** Whether the read is the one moving the view at the moment. */
      get following() {
        return following;
      },

      /** The listener has taken the view; the read stops moving it. */
      release() {
        following = false;
      },

      /**
       * The read is given the view back. Every caller is a listener naming a
       * place in the text — a read started, a sentence clicked or stepped to,
       * a read resumed — and being shown it is the point of asking.
       */
      claim() {
        following = true;
      },

      /**
       * Whether the view should be moved to keep the spoken word in sight,
       * given whether that word is in the band a following read keeps it in.
       *
       * The word arriving back in the band on its own is how a release ends.
       * It takes the listener scrolling to where the voice is, which is the
       * same gesture they left with and needs no control of its own.
       */
      wants(inBand) {
        if (!following && inBand) following = true;
        return following;
      },

      /**
       * Watch for the listener scrolling, until the returned function is
       * called.
       *
       * The gestures rather than the `scroll` event: a smooth scroll of the
       * read's own fires a stream of those and nothing in one says who asked
       * for it, so a reader listening to them would hear itself scroll and let
       * go of the view it had just taken.
       */
      watch(target = document) {
        const release = () => follow.release();
        const onKeyDown = (event) => {
          if (scrollsTheDocument(event)) follow.release();
        };
        // Capture and passive: a page that handles its own wheel and touch
        // still tells us, and this can never be why one of them was slow.
        // A same-origin frame is a view of its own. A wheel there does not
        // reach this page, and it is still the listener taking the view.
        const bound = new Set();
        const listen = (host) => {
          if (!host || bound.has(host)) return;
          bound.add(host);
          host.addEventListener("wheel", release, { passive: true, capture: true });
          host.addEventListener("touchmove", release, { passive: true, capture: true });
          host.addEventListener("keydown", onKeyDown, true);
        };
        const bind = (doc) => {
          // No window: the caller handed the target itself, including a test double.
          if (!doc?.defaultView) {
            listen(doc);
            return;
          }
          listen(doc.defaultView);
          let frames = [];
          try {
            frames = doc.defaultView.document.querySelectorAll("iframe, frame");
          } catch {
            frames = [];
          }
          for (const frame of frames) {
            try {
              if (frame.contentDocument) bind(frame.contentDocument);
            } catch {
              // A cross-origin frame has no document to watch.
            }
          }
        };
        bind(target);
        const onLoad = (event) => {
          const node = event.target;
          if (!node || (node.tagName !== "IFRAME" && node.tagName !== "FRAME")) return;
          try {
            if (node.contentDocument) bind(node.contentDocument);
          } catch {
            // Cross-origin.
          }
        };
        const framed = typeof target.querySelectorAll === "function";
        if (framed) target.addEventListener("load", onLoad, true);
        return () => {
          if (framed) target.removeEventListener("load", onLoad, true);
          for (const host of bound) {
            host.removeEventListener("wheel", release, true);
            host.removeEventListener("touchmove", release, true);
            host.removeEventListener("keydown", onKeyDown, true);
          }
        };
      },
    };

    return follow;
  }

  ns.follow = { createFollow, scrollsTheDocument };
})(globalThis.__readAloud);
