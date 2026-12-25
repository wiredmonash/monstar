interface RailLink {
  label: string;
  icon: string;
  route: string;
}

export const RAIL_LINKS: RailLink[] = [
  { label: 'Home', icon: 'pi pi-home', route: '/' },
  { label: 'Units', icon: 'pi pi-graduation-cap', route: '/list' },
  { label: 'Student Roles', icon: 'pi pi-briefcase', route: '/jobs' },
  { label: 'Changelog', icon: 'pi pi-sitemap', route: '/changelog' },
  { label: 'Contributions', icon: 'pi pi-info-circle', route: '/about' },
  { label: 'Ts & Cs', icon: 'pi pi-shield', route: '/terms-and-conditions' },
];
