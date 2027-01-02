import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent, by keyboard', () => {
  const resize = (style: string) =>
    window.frameElement?.setAttribute('style', style);
  afterEach(() => resize(''));

  const draw = (width: string) => {
    resize(`width: ${width}`);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideNoopAnimations(),
      ],
    });
    TestBed.inject(UserService).clearSession();
    const page = TestBed.createComponent(NavbarComponent);
    page.autoDetectChanges();
    const host: HTMLElement = page.nativeElement;
    const tabStops = () =>
      Array.from(host.querySelectorAll<HTMLElement>('a[href], button'))
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => el.getAttribute('aria-label') ?? el.innerText.trim());
    return { page, host, tabStops };
  };

  it('reaches the profile and every page of the rail', () => {
    const { page, tabStops } = draw('1280px');

    expect(tabStops()).toContain('Sign in');
    for (const { label } of page.componentInstance.railLinks)
      expect(tabStops()).toContain(label);
  });

  it('shows every page of the rail on a short laptop window', () => {
    const { host } = draw('1280px; height: 600px');
    const last = host.querySelector('.rail-links a:last-child');

    expect(last?.getBoundingClientRect().bottom).toBeLessThan(600);
  });

  it('opens and closes the rail on a phone, and focus goes along', async () => {
    const { page, host, tabStops } = draw('390px');
    expect(tabStops()).toContain('Menu');
    expect(tabStops()).not.toContain('Units');

    host.querySelector<HTMLElement>('.hamburger-menu')?.click();
    await page.whenStable();
    expect(tabStops()).toContain('Units');
    expect(document.activeElement?.className).toContain('rail-toggle');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await page.whenStable();
    expect(host.querySelector('.sidebar-rail.expanded')).toBeNull();
    expect(document.activeElement?.className).toContain('hamburger-menu');

    host.querySelector<HTMLElement>('.hamburger-menu')?.click();
    await page.whenStable();
    const home = host.querySelector<HTMLElement>('.rail-links a');
    home?.focus();
    home?.click();
    await page.whenStable();
    expect(document.activeElement?.className).toContain('hamburger-menu');
  });

  it('leaves the focus in a text field on Ctrl+S', async () => {
    const { page, host } = draw('1280px');
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();

    for (const open of [true, false]) {
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true })
      );
      await page.whenStable();
      expect(!!host.querySelector('.sidebar-rail.expanded')).toBe(open);
      expect(document.activeElement).toBe(field);
    }
    field.remove();
  });
});
