let chain = Promise.resolve();

/** Serialize live submit checks so two tabs cannot both pass the same quota or browser token. */
export async function withLiveSubmitLock<T>(work: () => Promise<T>): Promise<T> {
  let release: () => void = () => undefined;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const previous = chain;
  chain = next;
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
