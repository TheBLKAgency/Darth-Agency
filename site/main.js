/* ============================================
   SYN7 LABS — Animations & Effects
   ============================================ */

document.addEventListener('DOMContentLoaded', () => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- Staggered Fade-In ----
  const elements = document.querySelectorAll(
    '.transmission, .logo, .tagline, .divider, .features, .collective, .footer'
  );

  elements.forEach((el, i) => {
    if (prefersReducedMotion) {
      el.style.opacity = '1';
      return;
    }
    el.style.animationDelay = `${i * 0.2}s`;
    el.classList.add('animate-in');
  });

  // ---- Typing Effect on Tagline ----
  const tagline = document.querySelector('.tagline');
  if (tagline && !prefersReducedMotion) {
    const fullText = tagline.getAttribute('data-text');
    tagline.textContent = '';
    tagline.classList.add('typing');

    let charIndex = 0;
    const startDelay = elements.length * 200 + 400; // Wait for fade-in sequence

    setTimeout(() => {
      const typeInterval = setInterval(() => {
        tagline.textContent = fullText.slice(0, charIndex + 1);
        charIndex++;
        if (charIndex >= fullText.length) {
          clearInterval(typeInterval);
          // Remove cursor after a brief pause
          setTimeout(() => tagline.classList.remove('typing'), 1500);
        }
      }, 55);
    }, startDelay);
  }

  // ---- Ambient Glitch Burst ----
  if (!prefersReducedMotion) {
    const logo = document.querySelector('.logo');

    function triggerGlitch() {
      logo.classList.add('glitch-burst');
      setTimeout(() => logo.classList.remove('glitch-burst'), 180);
      const nextDelay = 4000 + Math.random() * 5000;
      setTimeout(triggerGlitch, nextDelay);
    }

    // Start glitch bursts after initial animations settle
    setTimeout(triggerGlitch, 3000);
  }
});
