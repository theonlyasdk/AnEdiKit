import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectOptionGroup {
  label?: string;
  options: SelectOption[];
}

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  onValueChange: (val: string) => void;
  options?: SelectOption[];
  groups?: SelectOptionGroup[];
  description?: string;
  disabled?: boolean;
}

export function SelectField({
  id,
  label,
  value,
  onValueChange,
  options,
  groups,
  description,
  disabled,
}: SelectFieldProps) {
  const allOptions = groups ? groups.flatMap((g) => g.options) : (options ?? []);
  const selectedLabel =
    allOptions.find((o) => o.value === value)?.label ?? value;

  return (
    <Field data-disabled={disabled || undefined}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Select
        value={value}
        onValueChange={(v) => {
          if (v !== null) onValueChange(v);
        }}
        disabled={disabled}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue>{selectedLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {groups
            ? groups.map((g, idx) => (
                <SelectGroup key={g.label ?? idx}>
                  {g.label && <SelectLabel>{g.label}</SelectLabel>}
                  {g.options.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))
            : options && (
                <SelectGroup>
                  {options.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
        </SelectContent>
      </Select>
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}

interface SwitchFieldProps {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  description?: string;
  disabled?: boolean;
}

export function SwitchField({
  id,
  label,
  checked,
  onCheckedChange,
  description,
  disabled,
}: SwitchFieldProps) {
  return (
    <Field
      orientation="horizontal"
      data-disabled={disabled || undefined}
      onClick={(e) => {
        if (disabled) return;
        if ((e.target as HTMLElement).closest('[role="switch"]')) return;
        onCheckedChange(!checked);
      }}
      className="cursor-pointer items-center justify-between rounded-lg border p-3 transition-[background-color,border-color,filter] duration-150 hover:border-primary/40 hover:bg-accent/40 active:brightness-80 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-60"
    >
      <div className="flex flex-col gap-0.5">
        <FieldLabel htmlFor={id} className="cursor-pointer">
          {label}
        </FieldLabel>
        {description && <FieldDescription>{description}</FieldDescription>}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </Field>
  );
}

interface SliderFieldProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onValueChange: (val: number) => void;
  description?: string;
}

export function SliderField({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onValueChange,
  description,
}: SliderFieldProps) {
  return (
    <Field>
      <div className="flex items-center justify-between">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <span className="text-xs font-medium text-muted-foreground">
          {value}
          {unit}
        </span>
      </div>
      <Slider
        id={id}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(val) => {
          const next = Array.isArray(val) ? val[0] : val;
          if (typeof next === "number") onValueChange(next);
        }}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}

interface InputFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  type?: string;
  description?: string;
  disabled?: boolean;
}

export function InputField({
  id,
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  description,
  disabled,
}: InputFieldProps) {
  return (
    <Field data-disabled={disabled || undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
      {description && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}
