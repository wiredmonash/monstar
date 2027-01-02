import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PERKS } from './perks';
import { PerksComponent } from './perks.component';

describe('PerksComponent', () => {
  let fixture: ComponentFixture<PerksComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const textOf = (selector: string) =>
    page().querySelector(selector)?.textContent?.trim() ?? '';
  const packets = () =>
    Array.from(page().querySelectorAll<HTMLElement>('.glass button'));
  const packetOf = (id: string) =>
    packets().find((packet) => packet.querySelector(`[src$="/${id}.svg"]`))!;
  const press = (element: HTMLElement) => {
    element.click();
    fixture.detectChanges();
  };
  const tapCard = () => press(page().querySelector<HTMLElement>('.reader')!);
  const pressKey = (key: string) =>
    press(
      Array.from(page().querySelectorAll<HTMLElement>('.keys button')).find(
        (button) => button.textContent?.trim() === key
      )!
    );

  beforeEach(() => {
    fixture = TestBed.createComponent(PerksComponent);
    fixture.detectChanges();
  });

  it('shows what a picked perk costs, who gets it and where', () => {
    press(packetOf('canva'));
    expect(textOf('.display .price')).toBe('$0.00');
    expect(textOf('.display h2')).toBe('Canva');

    press(packetOf('istp'));
    expect(textOf('.display .price')).toBe('½ price');
    expect(textOf('.display')).toContain('Full-time international');
    expect(page().querySelector<HTMLAnchorElement>('.display a')?.href).toBe(
      PERKS.find(({ id }) => id === 'istp')!.link
    );
  });

  it('puts an asterisk on the perks that not every student gets', () => {
    expect(
      packets().map((packet) => packet.textContent?.includes('*'))
    ).toEqual(PERKS.map(({ who }) => !!who));
  });

  it('only gives packets of the pressed key, never the same twice in a row', () => {
    const names = PERKS.filter(({ kind }) => kind === 'Cash').map(
      ({ name }) => name
    );
    pressKey('Cash');
    expect(packets().length).toBe(names.length);

    let last = '';
    for (let taps = 0; taps < 20; taps++) {
      tapCard();
      const name = textOf('.display h2');
      expect(names).toContain(name);
      expect(name).not.toBe(last);
      last = name;
    }
  });

  it('puts the packet back, with the focus on it', () => {
    press(packetOf('hoyts'));
    press(page().querySelector<HTMLElement>('[aria-label="Close"]')!);

    expect(textOf('.display h2')).toBe('Pick something');
    expect(document.activeElement).toBe(packetOf('hoyts'));
  });

  it('has a picture for each perk and links without a referral code', async () => {
    const pictures = await Promise.all(
      PERKS.map(({ id }) => fetch(`/art/perks/${id}.svg`))
    );

    expect(pictures.every(({ ok }) => ok)).toBeTrue();
    expect(PERKS.filter(({ link }) => new URL(link).search)).toEqual([]);
  });
});
