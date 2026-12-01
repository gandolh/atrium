import { useEffect, useState } from "react";

export function useDevSampleEpub(enabled: boolean): File | null {
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    if (!import.meta.env.DEV || !enabled) return;
    let cancelled = false;
    void (async () => {
      const { default: sampleUrl } = await import("./sample.epub?url");
      const res = await fetch(sampleUrl);
      const blob = await res.blob();
      if (!cancelled) {
        setFile(new File([blob], "sample.epub", { type: "application/epub+zip" }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return file;
}
