import { Toggle as BaseToggle } from "@base-ui/react/toggle";
import type { ComponentProps } from "react";

type WithClass<P> = Omit<P, "className"> & { className?: string };

export interface ToggleProps extends WithClass<Omit<ComponentProps<typeof BaseToggle>, "pressed" | "onPressedChange">> {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
}

export function Toggle({ pressed, onPressedChange, className, ...props }: ToggleProps) {
  return <BaseToggle {...props} pressed={pressed} onPressedChange={onPressedChange} className={className} />;
}
