import { Radio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";
import type { ComponentProps, ReactNode } from "react";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export interface RadioGroupProps<Value extends string> {
  label: string;
  value: Value;
  onValueChange: (value: Value) => void;
  className?: string;
  children: ReactNode;
}

export function RadioGroup<Value extends string>({
  label,
  value,
  onValueChange,
  className,
  children,
}: RadioGroupProps<Value>) {
  return (
    <BaseRadioGroup<Value> aria-label={label} value={value} onValueChange={onValueChange} className={className}>
      {children}
    </BaseRadioGroup>
  );
}

export interface RadioItemProps extends WithClass<Omit<ComponentProps<typeof Radio.Root>, "children">> {
  value: string;
  children?: ReactNode;
}

export function RadioItem({ className, children, ...props }: RadioItemProps) {
  return (
    <Radio.Root {...props} className={className}>
      {children}
    </Radio.Root>
  );
}
