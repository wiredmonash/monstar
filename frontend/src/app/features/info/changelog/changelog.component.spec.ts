import { ComponentFixture, TestBed } from '@angular/core/testing';
import changelog from '../../../../../public/changelog.json';
import { ChangelogData } from './changelog';
import { ChangelogComponent } from './changelog.component';

const { records }: ChangelogData = changelog;
const contents = records.flatMap(({ entries }) =>
  entries.map(({ content }) => content)
);
const names = contents.flatMap((content) => Object.keys(content));
const changes = contents
  .flatMap((content) => Object.values(content))
  .flatMap((list) => list ?? []);

describe('ChangelogComponent', () => {
  let fixture: ComponentFixture<ChangelogComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(page().querySelectorAll(selector), (element) =>
      (element.textContent ?? '').trim()
    );
  const press = (index: number) => {
    page().querySelectorAll('button')[index].click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(ChangelogComponent);
    fixture.detectChanges();
  });

  it('shows everything in the file', () => {
    expect(texts('h2')).toEqual(records.map(({ year }) => `${year}`));
    expect(texts('h3').at(-1)).toBe('September to November');
    expect(texts('h4 span')).toEqual(names);
    expect(texts('li')).toEqual(changes);
  });

  it('opens only the newest big change, and each name by itself', () => {
    const open = () => texts('h4:has([aria-expanded="true"]) span');
    const shown = () => page().querySelectorAll('ul:not([hidden])').length;
    expect(open()).toEqual([names[0]]);
    expect(shown()).toBe(1);

    press(2);
    expect(open()).toEqual([names[0], names[2]]);
    expect(shown()).toBe(2);

    press(0);
    expect(open()).toEqual([names[2]]);
    expect(shown()).toBe(1);
  });
});
