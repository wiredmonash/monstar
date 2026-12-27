import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { DropdownComponent } from './dropdown.component';

const KEY_CODES: Record<string, number> = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  ' ': 32,
  End: 35,
  Home: 36,
  ArrowUp: 38,
  ArrowDown: 40,
};

@Component({
  standalone: true,
  imports: [DropdownComponent, FormsModule],
  template: `
    <app-dropdown
      class="fruit"
      label="Fruit"
      placeholder="Any fruit"
      [options]="fruits"
      [(ngModel)]="fruit"
      (ngModelChange)="changes.push($event)"
    />
    <app-dropdown
      class="towns"
      multiple
      label="Town"
      placeholder="Any town"
      [options]="towns"
      [(ngModel)]="picked"
      (ngModelChange)="changes.push($event)"
    />
    <input />
  `,
})
class HostComponent {
  fruits = ['Apple', 'Banana', { label: 'Blueberry', value: 'blue' }, 'Cherry'];
  towns = [
    { label: 'South', items: ['Clayton', 'Moe'] },
    { label: 'North', items: ['Bendigo'] },
  ];
  fruit = 'Banana';
  picked: string[] | null = null;
  changes: unknown[] = [];
}

describe('DropdownComponent', () => {
  let page: ComponentFixture<HostComponent>;

  const pill = (name: string) =>
    page.nativeElement.querySelector(`.${name} button`) as HTMLButtonElement;
  const list = () => document.querySelector('[role="listbox"]');
  const options = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
  const selected = () =>
    options()
      .filter((option) => option.ariaSelected === 'true')
      .map((option) => option.textContent!.trim());
  const focused = () => document.activeElement!.textContent!.trim();
  const click = async (element: HTMLElement) => {
    element.click();
    await page.whenStable();
  };
  const press = async (...keys: string[]) => {
    for (const key of keys) {
      const event = new KeyboardEvent('keydown', {
        key,
        keyCode: KEY_CODES[key],
        bubbles: true,
        cancelable: true,
      });
      document.activeElement!.dispatchEvent(event);
      await page.whenStable();
    }
  };

  beforeEach(async () => {
    page = TestBed.createComponent(HostComponent);
    page.autoDetectChanges();
    await page.whenStable();
  });

  it('shows the picked option, or the placeholder', () => {
    expect(pill('fruit').innerText.trim()).toBe('Banana');
    expect(pill('towns').innerText.trim()).toBe('Any town');
    expect(pill('towns').ariaLabel).toBe('Town: Any town');
  });

  it('opens on the picked option and says so', async () => {
    expect(pill('fruit').ariaExpanded).toBe('false');
    await click(pill('fruit'));

    expect(pill('fruit').ariaExpanded).toBe('true');
    expect(list()!.ariaLabel).toBe('Fruit');
    expect(selected()).toEqual(['Banana']);
    expect(focused()).toBe('Banana');
  });

  it('picks one with the keyboard, closes and gives the focus back', async () => {
    pill('fruit').focus();
    await press('ArrowDown', 'ArrowDown', 'Enter');

    expect(page.componentInstance.fruit).toBe('blue');
    expect(page.componentInstance.changes).toEqual(['blue']);
    expect(pill('fruit').innerText.trim()).toBe('Blueberry');
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(pill('fruit'));
  });

  it('goes round, and to both ends', async () => {
    pill('fruit').focus();
    await press('ArrowUp', 'End');
    expect(focused()).toBe('Cherry');
    await press('ArrowDown');
    expect(focused()).toBe('Apple');
    await press('End', 'Home');
    expect(focused()).toBe('Apple');
  });

  it('keeps the value when the picked option is picked again', async () => {
    await click(pill('fruit'));
    await click(options()[1]);

    expect(page.componentInstance.fruit).toBe('Banana');
    expect(page.componentInstance.changes).toEqual([]);
    expect(list()).toBeNull();
  });

  it('jumps to typed letters, also from the closed pill', async () => {
    pill('fruit').focus();
    await press('c');
    expect(focused()).toBe('Cherry');

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'b', bubbles: true })
    );
    await press('l');
    expect(focused()).toBe('Blueberry');
    expect(page.componentInstance.changes).toEqual([]);
  });

  it('stays open for more than one, and keeps the order picked', async () => {
    pill('towns').focus();
    await press('ArrowDown', 'End', ' ', 'Home', 'Enter');

    expect(page.componentInstance.picked).toEqual(['Bendigo', 'Clayton']);
    expect(selected()).toEqual(['Clayton', 'Bendigo']);
    expect(pill('towns').ariaLabel).toBe('Town: Bendigo +1');
    expect(list()!.getAttribute('aria-multiselectable')).toBe('true');

    await press('Enter', 'End', ' ');
    expect(page.componentInstance.picked).toEqual([]);
    expect(pill('towns').innerText.trim()).toBe('Any town');
  });

  it('opens where there is room, within the screen', async () => {
    const box = () => {
      const panel = document.querySelector('.panel')!;
      panel.getAnimations().forEach((animation) => animation.finish());
      return panel.getBoundingClientRect();
    };
    const host: HTMLElement = page.nativeElement;
    host.style.cssText = 'position: fixed; top: 0; right: 0';
    await click(pill('towns'));
    const top = pill('towns').getBoundingClientRect();
    expect(box().top).toBeCloseTo(top.bottom + 8, 0);
    expect(box().right).toBeLessThanOrEqual(innerWidth - 7);

    await press('Escape');
    host.style.cssText = 'position: fixed; bottom: 0; left: 0';
    await click(pill('towns'));
    const bottom = pill('towns').getBoundingClientRect();
    expect(box().bottom).toBeCloseTo(bottom.top - 8, 0);
    expect(box().left).toBeGreaterThanOrEqual(7);
  });

  it('ends where the pill ends without room to the right', async () => {
    page.componentInstance.towns = [
      { label: 'South', items: ['Clayton by the sea'] },
    ];
    page.nativeElement.querySelector('.towns').style.cssText =
      'position: fixed; right: 30px; width: 60px';
    await click(pill('towns'));
    const panel = document.querySelector<HTMLElement>('.panel')!;
    const end = pill('towns').getBoundingClientRect().right;
    expect(panel.getBoundingClientRect().right).toBeCloseTo(end, 0);

    panel.style.left = `${end}px`; // Firefox starts it here, squeezed
    window.dispatchEvent(new Event('resize'));
    expect(panel.getBoundingClientRect().right).toBeCloseTo(end, 0);
  });

  it('follows the pill when a part of the page scrolls', async () => {
    const host: HTMLElement = page.nativeElement;
    host.style.cssText =
      'position: fixed; top: 0; height: 60px; overflow: auto';
    host.append(document.createElement('hr'));
    (host.lastChild as HTMLElement).style.height = '500px';
    await click(pill('towns'));
    const gap = () =>
      document.querySelector<HTMLElement>('.panel')!.offsetTop -
      scrollY -
      pill('towns').getBoundingClientRect().bottom;
    host.scrollTop = 20;
    host.dispatchEvent(new Event('scroll'));

    expect(gap()).toBeCloseTo(8, 0);
  });

  it('stays where it is when its scrollbar is pressed', async () => {
    await click(pill('towns'));
    const event = new MouseEvent('mousedown', { cancelable: true });
    list()!.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('cannot be opened while its form control is disabled', async () => {
    page.debugElement
      .query(By.directive(DropdownComponent))
      .componentInstance.setDisabledState(true);
    await page.whenStable();
    await click(pill('fruit'));

    expect(list()).toBeNull();
  });

  it('names the groups', async () => {
    await click(pill('towns'));
    const groups = Array.from(document.querySelectorAll('[role="group"]'));

    expect(groups.map((group) => group.ariaLabel)).toEqual(['South', 'North']);
  });

  it('keeps a value it does not offer', async () => {
    page.componentInstance.picked = ['Atlantis', 'Moe'];
    page.changeDetectorRef.markForCheck();
    await page.whenStable();
    await click(pill('towns'));
    await click(options()[0]);

    expect(page.componentInstance.picked).toEqual([
      'Atlantis',
      'Moe',
      'Clayton',
    ]);
  });

  it('ticks an option with an empty value, or shows the placeholder', async () => {
    page.componentInstance.fruit = '';
    page.changeDetectorRef.markForCheck();
    await page.whenStable();
    expect(pill('fruit').innerText.trim()).toBe('Any fruit');

    page.componentInstance.fruits = ['Apple', { label: 'None', value: '' }];
    page.changeDetectorRef.markForCheck();
    await page.whenStable();
    await click(pill('fruit'));
    expect(pill('fruit').innerText.trim()).toBe('None');
    expect(selected()).toEqual(['None']);
  });

  it('closes on Escape, which the page does not see', async () => {
    const heard = jasmine.createSpy();
    window.addEventListener('keydown', heard);
    await click(pill('towns'));
    await press('Escape');
    window.removeEventListener('keydown', heard);

    expect(list()).toBeNull();
    expect(document.activeElement).toBe(pill('towns'));
    expect(heard).not.toHaveBeenCalled();
  });

  it('closes on Tab, which goes on from the pill', async () => {
    await click(pill('towns'));
    await press('Tab');

    expect(list()).toBeNull();
    expect(document.activeElement).toBe(pill('towns'));
  });

  it('closes on a click outside, and on the pill itself', async () => {
    await click(pill('towns'));
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await page.whenStable();
    expect(list()).toBeNull();

    await click(pill('towns'));
    await click(pill('towns'));
    expect(list()).toBeNull();
  });

  it('closes from the pill in Safari, where a click focuses a parent', async () => {
    page.nativeElement.tabIndex = -1;
    await click(pill('towns'));
    page.nativeElement.focus();
    await click(pill('towns'));

    expect(list()).toBeNull();
  });

  it('closes when the focus is moved elsewhere, and leaves it there', async () => {
    await click(pill('towns'));
    const input: HTMLElement = page.nativeElement.querySelector('input');
    input.focus();
    await page.whenStable();

    expect(list()).toBeNull();
    expect(document.activeElement).toBe(input);
  });
});
