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
const MARGIN = 20;

export type DropdownOption = string | { label: string; value: string };

export interface DropdownGroup {
  label?: string;
  items: readonly DropdownOption[];
}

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
  icon = input('');
  placeholder = input('');
  /** The id of an element to read out with the pill, such as an error. */
  describedBy = input<string>();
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
    panel?.hidePopover?.();
    this.isOpen.set(false);
  }

  place() {
    const panel = this.panel()?.nativeElement;
    if (!panel?.showPopover) return;
    const pill = this.trigger().nativeElement.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;

    panel.style.minWidth = `${pill.width}px`;
    panel.style.maxHeight = '';
    panel.style.left = '0';
    const below = clientHeight - pill.bottom - 2 * GAP;
    const above = pill.top - 2 * GAP;
    const up = panel.offsetHeight > below && above > below;
    const room = Math.max(up ? above : below, 160);
    panel.style.maxHeight = `min(22rem, ${room}px)`;

    const { offsetWidth: width, offsetHeight: height } = panel;
    const inside = (at: number, end: number) =>
      Math.max(GAP, Math.min(at, end - GAP));
    const top = up ? pill.top - GAP - height : pill.bottom + GAP;
    const fits = Math.floor(pill.left) + width <= clientWidth - GAP;
    const left = fits ? pill.left : Math.max(MARGIN, pill.right - width);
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

  onPick(picked: readonly string[]) {
    if (!this.multiple()) this.value.set(picked);
    else {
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
      event.stopPropagation();
      this.close();
    }
    if (event.key === 'Tab' || (picks && !this.multiple())) this.close();
  }

  onPanelFocusout({ relatedTarget }: FocusEvent) {
    const next = relatedTarget as Node | null;
    if (
      next &&
      !this.panel()?.nativeElement.contains(next) &&
      !next.contains(this.trigger().nativeElement)
    )
      this.close();
  }
}
