/* global document, window */
const menuButton = document.querySelector('.menu-toggle');
const primaryNav = document.querySelector('.primary-nav');

if (menuButton && primaryNav) {
  menuButton.addEventListener('click', () => {
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!expanded));
    primaryNav.classList.toggle('is-open', !expanded);
  });
  primaryNav.addEventListener('click', event => {
    if (event.target.closest('a')) {
      menuButton.setAttribute('aria-expanded', 'false');
      primaryNav.classList.remove('is-open');
    }
  });
}

// Frosted nav buttons: the light follows the pointer and the pill tilts toward it, like the hero logo.
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.matchMedia('(hover: hover)').matches) {
  document.querySelectorAll('.primary-nav a').forEach(link => {
    link.addEventListener('pointermove', event => {
      const box = link.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      link.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      link.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      link.style.setProperty('--ry', ((x - 0.5) * 22).toFixed(1) + 'deg');
      link.style.setProperty('--rx', ((0.5 - y) * 18).toFixed(1) + 'deg');
    });
    link.addEventListener('pointerleave', () => {
      ['--mx', '--my', '--ry', '--rx'].forEach(p => link.style.removeProperty(p));
    });
  });
}
