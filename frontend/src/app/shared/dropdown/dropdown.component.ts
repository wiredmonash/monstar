import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { CdkListbox, CdkOption } from '@angular/cdk/listbox';

const GAP = 8;
const MARGIN = 20; // At the sides of a page on a phone, also in the styles

export type DropdownOption = string | { label: string; value: string };

export interface DropdownGroup {
  label?: string;
  items: readonly DropdownOption[];
}

/**
 * The CDK moves the focus, jumps to typed letters and sets the listbox roles.
 * The panel is a popover, so nothing on the page can cover or clip it.
 */
@Component({
  selector: 'app-dropdown',
  standalone: true,
  imports: [CdkListbox, CdkOption],
  templateUrl: './dropdown.component.html',
  styleUrl: './dropdown.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:pointerdown)': 'onPointerdown($event)',
    '(window:resize)': 'place()',
  },
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DropdownComponent),
      multi: true,
    },
  ],
})
export class DropdownComponent implements ControlValueAccessor {
  label = input.required<string>();
  options = input.required<
    readonly DropdownOption[] | readonly DropdownGroup[]
  >();
  /** A PrimeIcons class, such as `pi-sliders-h`. */
  icon = input('');
  placeholder = input('');
  multiple = input(false, { transform: booleanAttribute });

  isOpen = signal(false);
  disabled = signal(false);
  value = signal<readonly string[]>([]);

  groups = computed(() => {
    const options = this.options();
    const groups: readonly DropdownGroup[] = options.some(
      (o) => typeof o === 'object' && 'items' in o
    )
      ? (options as readonly DropdownGroup[])
      : [{ items: options as readonly DropdownOption[] }];
    return groups.map(({ label, items }) => ({
      label,
      items: items.map((o) =>
        typeof o === 'string' ? { label: o, value: o } : o
      ),
    }));
  });
  private labels = computed(
    () =>
      new Map(
        this.groups().flatMap(({ items }) =>
          items.map(({ label, value }) => [value, label] as const)
        )
      )
  );
  // A shared link can name a value we don't offer, which the CDK refuses
  offered = computed(() =>
    this.value().filter((value) => this.labels().has(value))
  );
  first = computed(() => {
    const [value] = this.value();
    return this.labels().get(value) ?? (value || this.placeholder());
  });
  more = computed(() =>
    this.value().length > 1 ? `+${this.value().length - 1}` : ''
  );
  name = computed(() =>
    `${this.label()}: ${this.first()} ${this.more()}`.trim()
  );

  private injector = inject(Injector);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private trigger =
    viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private panel = viewChild<ElementRef<HTMLElement>>('panel');
  private listbox = viewChild<unknown, ElementRef<HTMLElement>>(CdkListbox, {
    read: ElementRef,
  });

  private onChange: (value: string | string[]) => void = () => {};
  onTouched = () => {};

  constructor() {
    // Angular has no way to hear a part of the page scroll, which takes the pill along
    effect((onCleanup) => {
      if (!this.isOpen()) return;
      const follow = ({ target }: Event) => {
        if (target !== document && target !== this.listbox()?.nativeElement)
          this.place();
      };
      document.addEventListener('scroll', follow, true);
      onCleanup(() => document.removeEventListener('scroll', follow, true));
    });
  }

  /* ------------------------------ Form binding ------------------------------ */

  writeValue(value: string | string[] | null) {
    this.value.set([value ?? []].flat());
  }

  registerOnChange(fn: (value: string | string[]) => void) {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void) {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean) {
    this.disabled.set(disabled);
  }

  /* --------------------------- Opening and closing -------------------------- */

  toggle() {
    if (this.isOpen()) this.close();
    else this.open();
  }

  open(typed?: string) {
    this.isOpen.set(true);
    const show = () => {
      const pill = this.trigger().nativeElement;
      const { top, bottom } = pill.getBoundingClientRect();
      if (top < 0 || bottom > innerHeight)
        pill.scrollIntoView({ block: 'center', behavior: 'instant' });
      // Browsers from before 2024 may lack popovers, and show a plain element
      this.panel()?.nativeElement.showPopover?.();
      this.place();
      const listbox = this.listbox()?.nativeElement;
      listbox?.focus();
      if (typed)
        listbox?.dispatchEvent(new KeyboardEvent('keydown', { key: typed }));
    };
    afterNextRender(show, { injector: this.injector });
  }

  close() {
    const panel = this.panel()?.nativeElement;
    if (panel?.contains(document.activeElement))
      this.trigger().nativeElement.focus({ preventScroll: true });
    panel?.hidePopover?.(); // Angular removes it later, and Tab must not enter it
    this.isOpen.set(false);
  }

  place() {
    const panel = this.panel()?.nativeElement;
    if (!panel?.showPopover) return; // A plain element is at its pill already
    const pill = this.trigger().nativeElement.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;

    panel.style.minWidth = `${pill.width}px`;
    panel.style.maxHeight = '';
    panel.style.left = '0'; // The room to its right limits its width
    const below = clientHeight - pill.bottom - 2 * GAP;
    const above = pill.top - 2 * GAP;
    const up = panel.offsetHeight > below && above > below;
    // With little room at both sides it covers the pill, to show a few options
    const room = Math.max(up ? above : below, 160);
    panel.style.maxHeight = `min(22rem, ${room}px)`;

    const { offsetWidth: width, offsetHeight: height } = panel;
    const inside = (at: number, end: number) =>
      Math.max(GAP, Math.min(at, end - GAP));
    const top = up ? pill.top - GAP - height : pill.bottom + GAP;
    const fits = Math.floor(pill.left) + width <= clientWidth - GAP;
    const left = fits ? pill.left : Math.max(MARGIN, pill.right - width);
    // From the top of the page, so that the panel scrolls along with the pill
    panel.style.top = `${scrollY + inside(top, clientHeight - height)}px`;
    panel.style.left = `${scrollX + inside(left, clientWidth - width)}px`;
  }

  onPointerdown({ target }: Event) {
    if (this.isOpen() && !this.host.nativeElement.contains(target as Node))
      this.close();
  }

  onTriggerKeydown(event: KeyboardEvent) {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      this.open();
    } else if (key.length === 1 && key !== ' ') this.open(key);
  }

  /* ---------------------------------- List ---------------------------------- */

  onPick(picked: readonly string[]) {
    if (!this.multiple()) this.value.set(picked);
    else {
      // The CDK sorts them like the options, but the pill shows the first pick
      const kept = this.value().filter(
        (value) => picked.includes(value) || !this.labels().has(value)
      );
      const added = picked.filter((value) => !kept.includes(value));
      this.value.set([...kept, ...added]);
    }
    this.onChange(this.multiple() ? [...this.value()] : this.value()[0]);
  }

  onPanelClick(event: MouseEvent) {
    const option = (event.target as Element).closest('[role="option"]');
    if (option && !this.multiple()) this.close();
  }

  onPanelKeydown(event: KeyboardEvent) {
    const picks = event.key === 'Enter' || event.key === ' ';
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation(); // Pages have their own use for Escape
      this.close();
    }
    // Shift+Tab would stop at the pill and leave the list open
    if (event.key === 'Tab' || (picks && !this.multiple())) this.close();
  }

  /** Closes when a shortcut or script moves the focus out of the panel. */
  onPanelFocusout({ relatedTarget }: FocusEvent) {
    const next = relatedTarget as Node | null;
    if (
      next &&
      !this.panel()?.nativeElement.contains(next) &&
      // Safari focuses a parent of a clicked pill. The click closes the panel
      !next.contains(this.trigger().nativeElement)
    )
      this.close();
  }
}
