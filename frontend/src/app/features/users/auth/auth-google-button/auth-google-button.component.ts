import {
  Component,
  DestroyRef,
  ElementRef,
  EventEmitter,
  HostBinding,
  inject,
  Input,
  OnInit,
  Output,
  signal,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest } from 'rxjs';
import { StudentKeyService } from '../../student-key.service';
import { GoogleAuthButtonService } from './google-auth-button.service';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-auth-google-button',
  standalone: true,
  imports: [ButtonModule],
  templateUrl: './auth-google-button.component.html',
  styleUrl: './auth-google-button.component.scss',
})
export class AuthGoogleButtonComponent implements OnInit {
  @Output() credentialResponse = new EventEmitter<string>();

  @Input() size: string = '1.3rem';
  @HostBinding('style.--font-size')
  get fontSize() {
    return this.size;
  }

  @ViewChild('hiddenGoogleBtn', { static: true }) hiddenGoogleBtn!: ElementRef;

  private clientId =
    '671526426147-a16p1qi3iq3mtf672f7ka5hlpq8mvl3d.apps.googleusercontent.com';

  private googleAuthButtonService = inject(GoogleAuthButtonService);
  private studentKey = inject(StudentKeyService);
  private destroyRef = inject(DestroyRef);

  isLoading = true;
  hasError = false;
  protected readonly signingIn = this.googleAuthButtonService.signingIn;
  protected readonly showGoogleButton = signal(false);
  private initialised = false;

  ngOnInit(): void {
    combineLatest([
      this.googleAuthButtonService.isLoaded$,
      this.studentKey.nonce(),
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ([loaded, nonce]) => {
          if (loaded && !this.initialised) this.initialise(nonce);
        },
        error: (err) => this.fail(err),
      });
  }

  initialise(nonce: string) {
    try {
      google.accounts.id.initialize({
        client_id: this.clientId,
        callback: this.handleCredentialResponse.bind(this),
        ux_mode: 'popup',
        nonce,
      });

      this.initialised = true;
      this.isLoading = false;
    } catch (err) {
      this.fail(err);
    }
  }

  private fail(err: unknown) {
    console.error('Failed to initialise the google auth button', err);
    this.hasError = true;
    this.isLoading = false;
  }

  trigger() {
    let clicked = false;
    google.accounts.id.renderButton(this.hiddenGoogleBtn.nativeElement, {
      type: 'standard',
      theme: 'filled_black',
      click_listener: () => (clicked = true),
    });
    this.hiddenGoogleBtn.nativeElement
      .querySelector('div[role="button"]')
      ?.click();
    this.showGoogleButton.set(!clicked);
  }

  private handleCredentialResponse(
    response: google.accounts.id.CredentialResponse
  ) {
    this.credentialResponse.emit(response.credential);
  }
}
