import './styles/home-sections.css';

// Mission Control pulls in the Supabase client, so it only loads once the section is near the viewport.
const mission = document.querySelector('[data-home-mission]');
if (mission instanceof HTMLElement) {
  const load = () => import('./redesign/mission-control.js').then(({ mountMissionControlStatus }) => mountMissionControlStatus(mission));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '600px 0px' });
    io.observe(mission);
  } else load();
}
