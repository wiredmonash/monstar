import { Component, HostListener, ViewEncapsulation } from '@angular/core';

// Eight pink dots fly out from the pointer and fade on every mouse or touch click.
@Component({
  selector: 'app-click-burst',
  standalone: true,
  template: '',
  styleUrl: './click-burst.component.scss',
  // The dots live on <body>, outside this component's view, so its styles must be global
  encapsulation: ViewEncapsulation.None,
})
export class ClickBurstComponent {
  @HostListener('document:click', ['$event'])
  burst(event: MouseEvent): void {
    // detail is 0 for keyboard clicks, which have no pointer position
    if (event.detail === 0) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * 2 * Math.PI;
      const dot = document.createElement('span');
      dot.className = 'click-burst-dot';
      dot.style.left = `${event.clientX}px`;
      dot.style.top = `${event.clientY}px`;
      document.body.appendChild(dot);
      dot.animate(
        [
          { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
          {
            transform: `translate(calc(-50% + ${Math.cos(angle) * 44}px), calc(-50% + ${Math.sin(angle) * 44}px)) scale(0)`,
            // scale(0) already hides the dot; fading all the way made it too faint mid-flight
            opacity: 0.5,
          },
        ],
        { duration: 450, easing: 'ease-out' }
      ).onfinish = () => dot.remove();
    }
  }
}
