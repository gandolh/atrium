import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup as BaseToggleGroup } from "@base-ui/react/toggle-group";
import type { ComponentProps, ReactNode } from "react";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export interface ToggleGroupProps<Value extends string> {
  label: string;
  value: Value;
  onValueChange: (value: Value) => void;
  className?: string;
  children: ReactNode;
}

export function ToggleGroup<Value extends string>({
  label,
  value,
  onValueChange,
  className,
  children,
}: ToggleGroupProps<Value>) {
  return (
    <BaseToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const chosen = next[0];
        if (chosen !== undefined && chosen !== value) onValueChange(chosen as Value);
      }}
      className={className}
    >
      {children}
    </BaseToggleGroup>
  );
}

export interface ToggleItemProps extends WithClass<ComponentProps<typeof Toggle>> {
  value: string;
  children?: ReactNode;
}

export function ToggleItem({ className, children, ...props }: ToggleItemProps) {
  return (
    <Toggle {...props} className={className}>
      {children}
    </Toggle>
  );
}
