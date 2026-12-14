import { clickBurst, maskProfileUrl } from './app.component';

describe('maskProfileUrl', () => {
  it('replaces the username in profile page URLs', () => {
    expect(
      maskProfileUrl({
        type: 'pageview',
        url: 'https://monstar.wired.org.au/user/abcd1234?tab=reviews#top',
      })
    ).toEqual({
      type: 'pageview',
      url: 'https://monstar.wired.org.au/user/[username]?tab=reviews#top',
    });
  });

  it('leaves other pages alone', () => {
    const event = {
      type: 'pageview' as const,
      url: 'https://monstar.wired.org.au/unit/fit1008',
    };

    expect(maskProfileUrl(event)).toEqual(event);
  });
});

describe('clickBurst', () => {
  const dots = () => document.querySelectorAll('.click-burst-dot');
  const click = (detail: number) =>
    new MouseEvent('click', { detail, clientX: 40, clientY: 60 });

  afterEach(() => dots().forEach((dot) => dot.remove()));

  it('spawns eight dots at the pointer', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: false,
    } as MediaQueryList);
    clickBurst(click(1));

    expect(dots().length).toBe(8);
    expect((dots()[0] as HTMLElement).style.left).toBe('40px');
    expect((dots()[0] as HTMLElement).style.top).toBe('60px');
  });

  it('skips keyboard clicks', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: false,
    } as MediaQueryList);
    clickBurst(click(0));

    expect(dots().length).toBe(0);
  });

  it('skips visitors who prefer reduced motion', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: true,
    } as MediaQueryList);
    clickBurst(click(1));

    expect(dots().length).toBe(0);
  });
});
