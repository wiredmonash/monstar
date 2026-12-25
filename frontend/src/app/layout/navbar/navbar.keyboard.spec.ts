import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent, by keyboard', () => {
  const frame = window.frameElement as HTMLElement;
  afterEach(() => (frame.style.width = ''));

  const draw = (width: string) => {
    frame.style.width = width;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideNoopAnimations(),
      ],
    });
    const page = TestBed.createComponent(NavbarComponent);
    page.autoDetectChanges();
    const host: HTMLElement = page.nativeElement;
    // What Tab can reach, by its text or label
    const stops = () =>
      Array.from(host.querySelectorAll<HTMLElement>('a[href], button'))
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => el.getAttribute('aria-label') ?? el.innerText.trim());
    return { page, host, stops };
  };

  it('reaches the profile and every page of the rail', () => {
    const { page, host, stops } = draw('1280px');

    expect(host.querySelector('.profile')?.localName).toBe('button');
    for (const { label } of page.componentInstance.railLinks)
      expect(stops()).toContain(label);
  });

  it('opens and closes the rail on a phone, and focus goes along', async () => {
    const { page, host, stops } = draw('390px');
    expect(stops()).toContain('Menu');
    expect(stops()).not.toContain('Units');

    host.querySelector<HTMLElement>('.hamburger-menu')!.click();
    await page.whenStable();
    expect(stops()).toContain('Units');
    expect(document.activeElement?.className).toContain('rail-toggle');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await page.whenStable();
    expect(host.querySelector('.sidebar-rail.expanded')).toBeNull();
    expect(document.activeElement?.className).toContain('hamburger-menu');

    // The link to the page that is already open changes nothing else
    host.querySelector<HTMLElement>('.hamburger-menu')!.click();
    await page.whenStable();
    const home = host.querySelector<HTMLElement>('.rail-links a')!;
    home.focus();
    home.click();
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
