/* MaintainerOS motion layer — Anime.js (MIT, animejs.com) via CDN.
   Enhancement only: if the CDN fails, is blocked, or the visitor prefers
   reduced motion, every element is left in its final, readable state.
   Patterns (spotlight hero, staggered bento, border beam, animated text)
   are original implementations inspired by Aceternity UI / Magic UI /
   React Bits / Motion Primitives — no component code was copied.
   See DESIGN.md for the motion rules this file follows. */
(function motion() {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(pointer: fine)").matches;
  const anime = window.anime; // undefined when the CDN is unreachable

  /* Scroll progress + nav shadow: cheap, informative, kept even when
     reduced motion is on (no easing, just position). */
  const bar = document.querySelector(".scroll-progress");
  const nav = document.querySelector(".site-nav");
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(scrollY / max, 1) : 0})`;
    if (nav) nav.classList.toggle("is-scrolled", scrollY > 24);
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* Spotlight hero + bento cards: the light follows the cursor through
     CSS custom properties. Pointer-fine only; never on touch. */
  if (!reduced && finePointer) {
    document.querySelectorAll(".hero, .bento-card").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    });
  }

  /* Fallback path: no Anime.js or reduced motion -> final state, done. */
  if (reduced || typeof anime !== "function") {
    document.querySelectorAll(".reveal").forEach((el) => el.classList.add("in"));
    return;
  }
  document.documentElement.classList.add("has-motion");

  /* Hero entrance: eyebrow, headline lines, sub, actions, proof stats
     stagger up; the stage settles in from a slight tilt. Initial states
     are set here (not in CSS) so a CDN failure can never hide content. */
  const heroBits = document.querySelectorAll(
    ".hero .eyebrow, .hero h1, .hero-sub, .hero-actions, .hero-proof > div"
  );
  anime.set(heroBits, { opacity: 0, translateY: 28 });
  anime({
    targets: heroBits,
    opacity: [0, 1],
    translateY: [28, 0],
    duration: 950,
    delay: anime.stagger(90, { start: 80 }),
    easing: "cubicBezier(.22,1,.36,1)",
  });
  anime({
    targets: ".hero-stage",
    opacity: [0, 1],
    translateY: [36, 0],
    rotate: [1.2, 0],
    duration: 1150,
    delay: 220,
    easing: "cubicBezier(.22,1,.36,1)",
  });
  anime({
    targets: ".float-chip",
    opacity: [0, 1],
    scale: [0.85, 1],
    duration: 800,
    delay: anime.stagger(160, { start: 650 }),
    easing: "spring(1, 90, 12, 0)",
  });

  /* Animated text: the hero eyebrow cycles the maintainer jobs.
     The static text stays for screen readers via aria-label on the parent. */
  const rotator = document.querySelector(".word-rotator");
  if (rotator) {
    const words = ["triage", "review", "releases", "contributors", "rest"];
    let i = 0;
    setInterval(() => {
      anime({
        targets: rotator,
        opacity: [1, 0],
        translateY: [0, -8],
        duration: 320,
        easing: "easeInQuad",
        complete: () => {
          i = (i + 1) % words.length;
          rotator.textContent = words[i];
          anime({
            targets: rotator,
            opacity: [0, 1],
            translateY: [10, 0],
            duration: 420,
            easing: "cubicBezier(.22,1,.36,1)",
          });
        },
      });
    }, 2600);
  }

  /* Count-up proof numbers (08 modules, 46 tests, ...). Formatting
     (leading zero, decimal, suffix markup) is preserved. */
  const countUp = (el) => {
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.textContent));
    if (!node) return;
    const raw = node.textContent.trim();
    const target = parseFloat(raw);
    if (!Number.isFinite(target) || target === 0) return;
    const decimals = (raw.split(".")[1] || "").length;
    const pad = raw.startsWith("0") && !raw.includes(".") ? raw.length : 0;
    const state = { v: 0 };
    anime({
      targets: state,
      v: target,
      duration: 1100,
      easing: "cubicBezier(.22,1,.36,1)",
      update: () => {
        let text = state.v.toFixed(decimals);
        if (pad) text = text.padStart(pad, "0");
        node.textContent = text;
      },
      complete: () => { node.textContent = raw; },
    });
  };
  document.querySelectorAll(".hero-proof b").forEach(countUp);

  /* Scroll reveals with stagger, grouped by section. Elements already
     handled by app.js (.reveal/.stat/.panel/.show-card) keep that path;
     this adds the bento grid and numbers row as staggered groups. */
  const groups = [".bento-grid", ".numbers"];
  groups.forEach((selector) => {
    const group = document.querySelector(selector);
    if (!group) return;
    const items = group.children;
    anime.set(items, { opacity: 0, translateY: 30 });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        io.disconnect();
        anime({
          targets: items,
          opacity: [0, 1],
          translateY: [30, 0],
          duration: 850,
          delay: anime.stagger(85),
          easing: "cubicBezier(.22,1,.36,1)",
        });
        if (selector === ".numbers") {
          group.querySelectorAll("b").forEach(countUp);
        }
      });
    }, { threshold: 0.15 });
    io.observe(group);
  });

  /* Spring hover on primary actions and bento cards. Transform only,
     so layout never shifts; focus styles stay in CSS. */
  if (finePointer) {
    document.querySelectorAll(".btn-primary, .bento-card").forEach((el) => {
      el.addEventListener("pointerenter", () =>
        anime({ targets: el, scale: 1.025, duration: 450, easing: "spring(1, 120, 11, 0)" }));
      el.addEventListener("pointerleave", () =>
        anime({ targets: el, scale: 1, duration: 450, easing: "spring(1, 120, 13, 0)" }));
    });
  }
})();
