/**
 * `AbortSignal` without the DOM or Node type libraries. The engine is
 * synchronous, so it only ever *polls* `aborted` between steps — it never
 * subscribes, and it never needs `addEventListener`. A real `AbortSignal`
 * satisfies this structurally.
 */
export interface AbortLike {
  readonly aborted: boolean;
}
