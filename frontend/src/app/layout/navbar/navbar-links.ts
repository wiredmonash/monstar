export const RAIL_LINKS = [
  { label: 'Home', icon: 'pi pi-home', route: '/' },
  { label: 'Units', icon: 'pi pi-graduation-cap', route: '/list' },
  { label: 'Student roles', icon: 'pi pi-briefcase', route: '/jobs' },
  { label: 'Grades', icon: 'pi pi-calculator', route: '/grades' },
  { label: 'Changelog', icon: 'pi pi-sitemap', route: '/changelog' },
  { label: 'Contributions', icon: 'pi pi-info-circle', route: '/about' },
  { label: 'Ts & Cs', icon: 'pi pi-shield', route: '/terms-and-conditions' },
];

export const PAGE_LINKS = [
  { label: 'Units', route: '/list', pages: ['list', 'unit', 'map'] },
  { label: 'Grades', route: '/grades', pages: ['grades'] },
  { label: 'Student roles', route: '/jobs', pages: ['jobs'] },
];
