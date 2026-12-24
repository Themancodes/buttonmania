import { useLayoutEffect, useState } from 'preact/hooks';

/** A value the screens can watch. A change between drawing and listening is not missed: the server can answer that fast. */
export function store<T extends object>(value: T) {
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(change: Partial<T>) { value = { ...value, ...change }; listeners.forEach(f => f()); },
    use(): T {
      const [, redraw] = useState({}), drawn = value;
      useLayoutEffect(() => {
        const f = () => redraw({});
        listeners.add(f);
        if (value !== drawn) f();
        return () => { listeners.delete(f); };
      }, []);
      return value;
    },
  };
}
