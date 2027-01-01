import { TestBed } from '@angular/core/testing';
import { UserService } from '@features/users/user.service';
import { State } from '../user-profile.state';
import { ProfilePanelComponent } from './profile-panel.component';

describe('ProfilePanelComponent', () => {
  it('edits the name, logs out and deletes with buttons, and keeps the focus', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: UserService, useValue: {} }],
    });
    const fixture = TestBed.createComponent(ProfilePanelComponent);
    const state: State = {
      username: 'abcd0001',
      authcate: null,
      user: null,
      profileImg: '',
      isCurrentUser: true,
      reviews: [],
    };
    fixture.componentRef.setInput('state', state);
    const page: HTMLElement = fixture.nativeElement;
    document.body.append(page);
    fixture.autoDetectChanges();

    const buttons = Array.from(page.querySelectorAll('button'));
    const names = buttons.map((button) => button.innerText.trim());
    expect(names).toContain('Logout');
    expect(names).toContain('Delete account');

    buttons[names.indexOf('abcd0001')].click();
    const field = document.activeElement;
    expect(field?.getAttribute('aria-label')).toBe('Username');

    field?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.activeElement?.textContent?.trim()).toBe('abcd0001');
    page.remove();
  });
});
