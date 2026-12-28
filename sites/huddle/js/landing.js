// The landing page's motion: the 3D island, the sealing text that scrambles into
// ciphertext, the numbers that count, and each chapter's animation as it scrolls in.
// Everything respects "reduce motion": the page then shows each scene's last frame.

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789_-·";

/**
 * Write rupees the Indian way.
 *
 * :param amount: The number.
 * :return: The text, such as 23,930.
 */
function grouped(amount) {
  return Math.round(amount).toLocaleString("en-IN");
}

/**
 * Turn a text into another through random characters, as if it were being encrypted.
 *
 * :param element: The element.
 * :param from: The start text.
 * :param to: The end text.
 * :param ms: How long.
 * :return: A promise that resolves when done.
 */
function scramble(element, from, to, ms = 900) {
  if (REDUCED) {
    element.textContent = to;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = performance.now();
    const length = Math.max(from.length, to.length);
    const step = (now) => {
      const progress = Math.min(1, (now - start) / ms);
      let text = "";
      for (let i = 0; i < length; i += 1) {
        const settle = i / length;
        text += progress > settle + 0.25 ? to[i] || "" : progress > settle * 0.5 ? GLYPHS[Math.floor(Math.random() * GLYPHS.length)] : from[i] || "";
      }
      element.textContent = text;
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        element.textContent = to;
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}

/**
 * Count a number from data-from to data-to.
 *
 * :param element: The element.
 * :param ms: How long.
 */
function count(element, ms = 1400) {
  const from = Number(element.dataset.from || 0);
  const to = Number(element.dataset.to || 0);
  if (REDUCED) {
    element.textContent = grouped(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const progress = Math.min(1, (now - start) / ms);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = grouped(from + (to - from) * eased);
    if (progress < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}

/**
 * Loop a scramble between the plain text and the sealed text, for the hero's ticket.
 *
 * :param element: The element with data-plain and data-sealed.
 */
async function loopSeal(element) {
  const plain = element.dataset.plain;
  const sealed = element.dataset.sealed;
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 1600));
    element.closest(".ticket, .phone")?.classList.add("sealed");
    await scramble(element, plain, sealed, 1000);
    await new Promise((resolve) => setTimeout(resolve, 2600));
    element.closest(".ticket, .phone")?.classList.remove("sealed");
    await scramble(element, sealed, plain, 700);
  }
}

/**
 * Play each chapter's animation once, as it scrolls into view.
 */
function chapters() {
  const play = (section) => {
    section.classList.add("play");
    for (const number of section.querySelectorAll(".count")) {
      setTimeout(() => count(number), 500);
    }
    const seal = section.querySelector(".big-scramble");
    if (seal) {
      setTimeout(() => {
        section.querySelector(".phone")?.classList.add("sealed");
        scramble(seal, seal.dataset.plain, seal.dataset.sealed, 1200);
      }, 700);
    }
  };
  if (REDUCED || !("IntersectionObserver" in window)) {
    document.querySelectorAll(".chapter").forEach(play);
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        play(entry.target);
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.35 });
  document.querySelectorAll(".chapter").forEach((section) => observer.observe(section));
}

/**
 * Start the 3D island, or show the still picture where WebGL is missing.
 */
async function island() {
  const canvas = document.querySelector("#island");
  if (!canvas) {
    return;
  }
  try {
    const { mountIsland } = await import("./island.bundle.js");
    mountIsland(canvas, { still: REDUCED });
  } catch (error) {
    console.warn("The 3D island could not start", error);
    canvas.closest(".diorama")?.classList.add("no-3d");
  }
}

/**
 * Tilt the floating cards a little with the pointer, for depth.
 */
function parallax() {
  if (REDUCED) {
    return;
  }
  const cards = [...document.querySelectorAll(".float")];
  window.addEventListener("pointermove", (event) => {
    const x = event.clientX / window.innerWidth - 0.5;
    const y = event.clientY / window.innerHeight - 0.5;
    cards.forEach((card, index) => {
      const depth = 6 + (index % 3) * 5;
      card.style.setProperty("--px", `${(-x * depth).toFixed(1)}px`);
      card.style.setProperty("--py", `${(-y * depth).toFixed(1)}px`);
    });
  }, { passive: true });
}

island();
chapters();
parallax();
document.querySelectorAll(".ticket .scramble").forEach((element) => loopSeal(element));
document.querySelector(".stage")?.classList.add("play");
