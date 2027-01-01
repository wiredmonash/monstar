import { ComponentFixture, TestBed } from '@angular/core/testing';
import changelog from '../../../../../public/changelog.json';
import { ChangelogData } from './changelog';
import { ChangelogComponent } from './changelog.component';

const { records }: ChangelogData = changelog;
const contents = records.flatMap(({ entries }) =>
  entries.map(({ content }) => content)
);
const names = contents.flatMap((content) => Object.keys(content));
const textsOf = contents.flatMap((content) =>
  Object.values(content).map((list) => list ?? [])
);

describe('ChangelogComponent', () => {
  let fixture: ComponentFixture<ChangelogComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(page().querySelectorAll(selector), (element) =>
      (element.textContent ?? '').trim()
    );
  const press = (index: number) =>
    page().querySelectorAll('button')[index].click();

  beforeEach(() => {
    fixture = TestBed.createComponent(ChangelogComponent);
    fixture.detectChanges();
  });

  it('shows everything in the file', () => {
    expect(texts('h2')).toEqual(records.map(({ year }) => `${year}`));
    expect(texts('h3').at(-1)).toBe('September to November');
    expect(texts('h4 span')).toEqual(names);
    expect(texts('li')).toEqual(textsOf.flat());
  });

  it('opens one text at a time, and moves no name', () => {
    const open = () => texts('ul:popover-open li');
    const places = () =>
      Array.from(page().querySelectorAll('h4'), (name) =>
        Math.round(name.getBoundingClientRect().top)
      );
    const closed = places();
    expect(open()).toEqual([]);

    press(0);
    expect(open()).toEqual(textsOf[0]);
    expect(places()).toEqual(closed);

    press(2);
    expect(open()).toEqual(textsOf[2]);

    press(2);
    expect(open()).toEqual([]);
  });

  it('opens above the name when there is no room below it', async () => {
    const name = page().querySelectorAll('h4')[2];
    const note = page().querySelectorAll('ul')[2];
    name.scrollIntoView({ block: 'end' });

    press(2);
    await new Promise((done) => note.addEventListener('toggle', done));
    fixture.detectChanges();

    expect(note.getBoundingClientRect().bottom).toBeLessThan(
      name.getBoundingClientRect().top
    );
  });
});
