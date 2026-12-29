import { TestBed } from '@angular/core/testing';
import { StudentKeyService } from '../../student-key.service';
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
    const id = jasmine.createSpyObj('id', ['initialize', 'renderButton']);
    const nonce = TestBed.inject(StudentKeyService).nonce();
    Object.assign(window, { google: { accounts: { id } } });
    const { fixture, button } = render();
    await nonce;
    await fixture.whenStable();
    fixture.detectChanges();
    Reflect.deleteProperty(window, 'google');

    expect(id.initialize).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ nonce: await nonce })
    );
    expect(button.querySelector('.p-button-loading-icon')).toBeNull();
  });
});
