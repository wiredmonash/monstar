export type DropdownOption = string | { label: string; value: string };

export interface DropdownGroup {
  label?: string;
  items: readonly DropdownOption[];
}
