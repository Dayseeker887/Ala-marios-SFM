const drawer = document.getElementById('mobile-menu');
const toggle = document.getElementById('mobile-menu-toggle');
const nav = document.getElementById('main-nav');
const desktopActions = nav.parentElement;
const mobile = matchMedia('(max-width: 850px)');

toggle.addEventListener('click', () => {
  if (!mobile.matches || drawer.open) return;
  document.getElementById('mobile-menu-brand').textContent = document.getElementById('brand').textContent;
  document.getElementById('mobile-menu-logo').src = document.getElementById('logo').src;
  drawer.append(nav);
  drawer.showModal();
  toggle.setAttribute('aria-expanded', 'true');
});

document.getElementById('mobile-menu-close').addEventListener('click', () => drawer.close());
drawer.addEventListener('click', event => {
  const bounds = drawer.getBoundingClientRect();
  const outside = event.clientX < bounds.left || event.clientX > bounds.right ||
    event.clientY < bounds.top || event.clientY > bounds.bottom;
  if ((event.target === drawer && outside) || event.target.closest('a[href]')) drawer.close();
});
drawer.addEventListener('close', () => {
  desktopActions.prepend(nav);
  toggle.setAttribute('aria-expanded', 'false');
});
mobile.addEventListener('change', event => {
  if (!event.matches && drawer.open) drawer.close();
});
