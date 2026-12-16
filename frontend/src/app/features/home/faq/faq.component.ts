import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { AccordionModule } from 'primeng/accordion';
import { ButtonModule } from 'primeng/button';

@Component({
  selector: 'app-faq',
  standalone: true,
  imports: [AccordionModule, ButtonModule],
  templateUrl: './faq.component.html',
  styleUrl: './faq.component.scss',
})
export class FaqComponent {
  constructor(private router: Router) {}

  navigateTo(nav: string) {
    this.router.navigate([nav]);
  }
}
