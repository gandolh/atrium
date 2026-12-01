import { useEffect } from "react";

import { useReaderStore } from "../store/reader-store";

export function usePreviewReaderIsolation(): void {
  useEffect(() => {
    const { loadedBookId, loadedVersionId, initialLocation, currentLocation, progressFraction } =
      useReaderStore.getState();

    useReaderStore.setState({
      loadedBookId: null,
      loadedVersionId: null,
      initialLocation: null,
      currentLocation: null,
      progressFraction: null,
    });

    return () => {
      useReaderStore.setState({
        loadedBookId,
        loadedVersionId,
        initialLocation,
        currentLocation,
        progressFraction,
      });
    };
  }, []);
}
