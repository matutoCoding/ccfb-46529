import { useEffect, useState } from 'react';

let pushToast: (msg: string) => void = () => undefined;

export function toast(msg: string): void {
  pushToast(msg);
}

export function ToastHost(): JSX.Element {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([]);
  useEffect(() => {
    pushToast = (msg) => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs, { id, msg }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 2600);
    };
  }, []);
  return (
    <div className="toast-wrap">
      {items.map((x) => (
        <div key={x.id} className="toast">{x.msg}</div>
      ))}
    </div>
  );
}
