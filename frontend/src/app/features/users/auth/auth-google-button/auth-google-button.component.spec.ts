import { TestBed } from '@angular/core/testing';
import { StudentKeyService } from '../../student-key.service';
import { AuthGoogleButtonComponent } from './auth-google-button.component';
import { GoogleAuthButtonService } from './google-auth-button.service';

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

  const renderReady = async () => {
    const rendered = render();
    await TestBed.inject(StudentKeyService).nonce();
    await rendered.fixture.whenStable();
    rendered.fixture.detectChanges();
    return rendered;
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
    const signingIn = () => TestBed.inject(GoogleAuthButtonService).signingIn;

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

    it('opens the sign-in window after Google has swapped its button for an iframe', async () => {
      googleDraws('<div role="button"></div><iframe></iframe>');
      const { fixture, button } = await renderReady();
      fixture.nativeElement.querySelector('div[role="button"]')?.remove();

      button.click();
      fixture.detectChanges();

      expect(googleWindow).toHaveBeenCalledTimes(1);
      expect(button.isConnected).toBeTrue();
      expect(
        fixture.nativeElement.querySelector('.hidden-google-btn iframe')
      ).not.toBeNull();
    });

    it("shows Google's own button when that does not take our click", async () => {
      googleDraws('<iframe></iframe>');
      const { fixture, button } = await renderReady();

      button.click();
      fixture.detectChanges();

      expect(button.isConnected).toBeFalse();
      expect(fixture.nativeElement.querySelector('iframe')).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector('.hidden-google-btn')
      ).toBeNull();
    });

    it('says that it is signing in and opens no other window', async () => {
      googleDraws('<div role="button"></div>');
      const { fixture, button } = await renderReady();
      signingIn().set(true);
      fixture.detectChanges();

      expect(button.disabled).toBeTrue();
      expect(button.textContent).toContain('Signing you in…');
      button.parentElement?.click();
      expect(googleWindow).not.toHaveBeenCalled();

      signingIn().set(false);
      fixture.detectChanges();

      expect(button.textContent).toContain('Sign in with Google');
      button.click();
      expect(googleWindow).toHaveBeenCalledTimes(1);
    });

    it("takes the place of Google's own button while signing in", async () => {
      googleDraws('<iframe></iframe>');
      const { fixture, button } = await renderReady();
      const { nativeElement } = fixture;
      button.click();
      signingIn().set(true);
      fixture.detectChanges();

      expect(nativeElement.textContent).toContain('Signing you in…');
      expect(
        nativeElement.querySelector('.hidden-google-btn iframe')
      ).not.toBeNull();

      signingIn().set(false);
      fixture.detectChanges();

      expect(nativeElement.querySelector('button')).toBeNull();
      expect(nativeElement.querySelector('.hidden-google-btn')).toBeNull();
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

  it('asks Google to sign the nonce of this browser', async () => {
    const id = jasmine.createSpyObj('id', ['initialize']);
    Object.assign(window, { google: { accounts: { id } } });
    const { button } = await renderReady();
    Reflect.deleteProperty(window, 'google');

    expect(id.initialize).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        nonce: await TestBed.inject(StudentKeyService).nonce(),
      })
    );
    expect(button.querySelector('.p-button-loading-icon')).toBeNull();
  });
});
