import { Component } from '@angular/core';
import { useCanonical } from '@shared/seo.service';

@Component({
  selector: 'app-terms-and-conds',
  standalone: true,
  imports: [],
  templateUrl: './terms-and-conds.component.html',
  styleUrl: './terms-and-conds.component.scss',
})
export class TermsAndCondsComponent {
  constructor() {
    useCanonical('/terms-and-conditions');
  }
}
