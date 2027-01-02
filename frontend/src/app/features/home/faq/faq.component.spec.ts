import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaqComponent } from './faq.component';

describe('FaqComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(FaqComponent);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return page;
  }

  it('shows an answer only while its card is turned over', () => {
    const page = render();
    const [firstCard] = Array.from(page.querySelectorAll('summary'));
    const answers = () =>
      Array.from(
        page.querySelectorAll('.answer'),
        (answer) => getComputedStyle(answer).visibility
      );
    const turnOver = () => {
      firstCard.click();
      page.getAnimations({ subtree: true }).forEach((turn) => turn.finish());
    };
    expect(answers()).toEqual(['hidden', 'hidden', 'hidden', 'hidden']);

    turnOver();
    expect(answers()).toEqual(['visible', 'hidden', 'hidden', 'hidden']);

    turnOver();
    expect(answers()).toEqual(['hidden', 'hidden', 'hidden', 'hidden']);
  });

  it('links to the terms and to the team', () => {
    const links = render().querySelectorAll('a');
    expect(Array.from(links, (link) => link.getAttribute('href'))).toEqual([
      '/terms-and-conditions',
      '/about',
    ]);
  });
});
