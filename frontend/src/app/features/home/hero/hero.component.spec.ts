import { HeroComponent } from './hero.component';

describe('HeroComponent', () => {
  it('swaps the subheader for a different one while it is faded out', () => {
    jasmine.clock().install();
    // Draws the first candidate, which must not be the subheader already shown
    spyOn(Math, 'random').and.returnValue(0);
    const hero = new HeroComponent(null!);
    hero.ngOnInit();

    jasmine.clock().tick(4000);
    expect(hero.subheaderState).toBe('out');
    expect(hero.subheaderCurrentIndex).toBe(0);

    jasmine.clock().tick(500);
    expect(hero.subheaderState).toBe('in');
    expect(hero.subheaderCurrentIndex).toBe(1);

    hero.ngOnDestroy();
    jasmine.clock().tick(4000);
    expect(hero.subheaderState).toBe('in'); // stopped
    jasmine.clock().uninstall();
  });
});
