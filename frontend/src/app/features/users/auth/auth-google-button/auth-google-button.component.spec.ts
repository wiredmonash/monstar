import { TestBed } from '@angular/core/testing';
import { AuthGoogleButtonComponent } from './auth-google-button.component';

describe('AuthGoogleButtonComponent', () => {
  let script: HTMLScriptElement;

  const render = () => {
    const fixture = TestBed.createComponent(AuthGoogleButtonComponent);
    fixture.detectChanges();
    return {
      fixture,
      button: fixture.nativeElement.querySelector(
        'button'
      ) as HTMLButtonElement,
    };
  };

  beforeEach(() => {
    // Catch the script instead of asking Google for it
    spyOn(document.head, 'appendChild').and.callFake(
      <T extends Node>(node: T) => {
        script = node as unknown as HTMLScriptElement;
        return node;
      }
    );
  });

  describe('once Google is ready', () => {
    let googleWindow: jasmine.Spy;

    const googleDraws = (html: string) => {
      const renderButton: typeof google.accounts.id.renderButton = (
        parent,
        { click_listener }
      ) => {
        parent.innerHTML = html;
        parent.querySelector('div')?.addEventListener('click', () => {
          googleWindow();
          click_listener?.();
        });
      };
      Object.assign(window, {
        google: { accounts: { id: { initialize: () => {}, renderButton } } },
      });
    };

    beforeEach(() => (googleWindow = jasmine.createSpy('googleWindow')));
    afterEach(() => Reflect.deleteProperty(window, 'google'));

    it('opens the sign-in window after Google has swapped its button for an iframe', () => {
      googleDraws('<div role="button"></div><iframe></iframe>');
      const { fixture, button } = render();
      fixture.nativeElement.querySelector('div[role="button"]')?.remove();

      button.click();
      fixture.detectChanges();

      expect(googleWindow).toHaveBeenCalledTimes(1);
      expect(button.isConnected).toBeTrue();
      expect(
        fixture.nativeElement.querySelector('.hidden-google-btn iframe')
      ).not.toBeNull();
    });

    it("shows Google's own button when that does not take our click", () => {
      googleDraws('<iframe></iframe>');
      const { fixture, button } = render();

      button.click();
      fixture.detectChanges();

      expect(button.isConnected).toBeFalse();
      expect(fixture.nativeElement.querySelector('iframe')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('.hidden-google-btn')
      ).toBeNull();
    });
  });

  it('stops loading and says so when the script is blocked', () => {
    const { fixture, button } = render();
    expect(button.querySelector('.p-button-loading-icon')).not.toBeNull();

    script.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(button.querySelector('.p-button-loading-icon')).toBeNull();
    expect(button.disabled).toBeTrue();
    expect(button.textContent).toContain('Google sign-in unavailable');
  });

  it('still says so when the page is opened again', () => {
    render();
    script.dispatchEvent(new Event('error'));

    expect(render().button.textContent).toContain('Google sign-in unavailable');
  });
});
