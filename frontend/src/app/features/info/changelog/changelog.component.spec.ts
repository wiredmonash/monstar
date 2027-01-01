import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChangelogData } from './changelog';
import { ChangelogComponent } from './changelog.component';

const CHANGELOG: ChangelogData = {
  records: [
    {
      year: 2026,
      entries: [
        {
          month: 2,
          content: {
            'Unit Map': ['See what a unit unlocks.', 'Zoom in and out.'],
            'Handy Touches': ['Fixed a button.'],
          },
        },
      ],
    },
    {
      year: 2025,
      entries: [
        {
          monthStart: 9,
          monthEnd: 11,
          content: { 'Project Genesis': ['Where it began.'] },
        },
      ],
    },
  ],
};

describe('ChangelogComponent', () => {
  let fixture: ComponentFixture<ChangelogComponent>;
  let http: HttpTestingController;

  const page = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(page().querySelectorAll(selector), (element) =>
      (element.textContent ?? '').trim()
    );
  const press = (text: string) => {
    Array.from(page().querySelectorAll('button'))
      .find((button) => button.textContent?.includes(text))
      ?.click();
    fixture.detectChanges();
  };
  const answer = () => {
    http.expectOne('changelog.json').flush(CHANGELOG);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ChangelogComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ChangelogComponent);
    fixture.detectChanges();
  });

  it('names every change, and opens only the newest big one', () => {
    answer();

    expect(texts('h2')).toEqual(['2026', '2025']);
    expect(texts('h3')).toEqual(['February', 'September to November']);
    expect(texts('h4 span')).toEqual([
      'Unit Map',
      'Handy Touches',
      'Project Genesis',
    ]);
    expect(texts('ul:not([hidden]) li')).toEqual([
      'See what a unit unlocks.',
      'Zoom in and out.',
    ]);
  });

  it('opens and closes each name by itself', () => {
    answer();

    press('Handy Touches');
    press('Unit Map');
    expect(texts('ul:not([hidden]) li')).toEqual(['Fixed a button.']);
    expect(texts('[aria-expanded="true"] span')).toEqual(['Handy Touches']);
  });

  it('can load again after a failure', () => {
    http
      .expectOne('changelog.json')
      .flush('', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();
    expect(texts('[role="alert"]')).toEqual(['Could not load the changelog.']);

    press('Try again');
    expect(texts('[role="alert"]')).toEqual([]);

    answer();
    expect(texts('h2')).toEqual(['2026', '2025']);
  });
});
