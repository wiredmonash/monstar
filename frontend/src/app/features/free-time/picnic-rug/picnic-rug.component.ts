import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-picnic-rug',
  standalone: true,
  imports: [ButtonModule, RouterLink],
  templateUrl: './picnic-rug.component.html',
  styleUrl: './picnic-rug.component.scss',
})
export class PicnicRugComponent {
  protected readonly user = toSignal(inject(UserService).currentUser$);
}
