import { Component } from '@angular/core';
import { useCanonical } from '@shared/seo.service';

@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [],
  templateUrl: './privacy.component.html',
  // Same look as the terms page.
  styleUrl: '../terms-and-conds/terms-and-conds.component.scss',
})
export class PrivacyComponent {
  constructor() {
    useCanonical('/privacy');
  }
}
