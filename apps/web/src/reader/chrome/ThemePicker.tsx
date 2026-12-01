import { ToggleGroup, ToggleItem } from "../../components/ui/ToggleGroup";
import { useReaderStore, type Theme } from "../../store/reader-store";

const THEMES: { value: Exclude<Theme, "system">; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "sepia", label: "Sepia" },
  { value: "dark", label: "Dark" },
];

const SWATCH =
  "grid h-11 w-full place-items-center overflow-hidden rounded-cover border text-base transition-shadow group-data-pressed:ring-2 group-data-pressed:ring-reader-accent";

export function ThemePicker() {
  const theme = useReaderStore((s) => s.theme);
  const setTheme = useReaderStore((s) => s.setTheme);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-reader-fg/80">Theme</span>
      <ToggleGroup label="Theme" value={theme} onValueChange={setTheme} className="flex gap-2">
        {THEMES.map((t) => (
          <PickerItem key={t.value} value={t.value} label={t.label}>
            <span
              aria-hidden="true"
              className={SWATCH}
              style={{
                backgroundColor: `var(--theme-${t.value}-bg)`,
                color: `var(--theme-${t.value}-fg)`,
                borderColor: `var(--theme-${t.value}-border)`,
                fontFamily: "var(--font-reading)",
              }}
            >
              Aa
            </span>
          </PickerItem>
        ))}
        <PickerItem value="system" label="System">
          <span
            aria-hidden="true"
            className={`${SWATCH} grid-cols-2`}
            style={{ borderColor: "var(--theme-light-border)", fontFamily: "var(--font-reading)" }}
          >
            <span
              className="grid size-full place-items-center"
              style={{ backgroundColor: "var(--theme-light-bg)", color: "var(--theme-light-fg)" }}
            >
              A
            </span>
            <span
              className="grid size-full place-items-center"
              style={{ backgroundColor: "var(--theme-dark-bg)", color: "var(--theme-dark-fg)" }}
            >
              a
            </span>
          </span>
        </PickerItem>
      </ToggleGroup>
    </div>
  );
}

function PickerItem({ value, label, children }: { value: Theme; label: string; children: React.ReactNode }) {
  return (
    <ToggleItem
      value={value}
      aria-label={label}
      className="group flex flex-1 flex-col items-center gap-1 rounded-card outline-none focus-visible:ring-2 focus-visible:ring-reader-accent"
    >
      {children}
      <span className="text-micro text-reader-fg/80 group-data-pressed:font-medium group-data-pressed:text-reader-fg">
        {label}
      </span>
    </ToggleItem>
  );
}
