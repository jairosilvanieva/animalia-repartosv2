"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { money } from "@/lib/orders";
import { cn } from "@/lib/utils";

export type SystemProduct = {
  product_id: number;
  product_code: string | null;
  product_name: string;
  unit_price: number;
  exact: boolean;
};

// Busca en la lista del sistema por código manual, código de barras o nombre.
// Enter (o lector de códigos) elige la coincidencia exacta sin enviar el formulario.
export function ProductInput({ value, onType, onPick }: {
  value: string;
  onType: (text: string) => void;
  onPick: (product: SystemProduct) => void;
}) {
  const [results, setResults] = useState<SystemProduct[]>([]);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sequence = useRef(0);

  function close() {
    clearTimeout(timer.current);
    sequence.current++;
    setResults([]);
  }

  async function search(text: string, pickExact: boolean) {
    const current = ++sequence.current;
    if (text.trim().length < 2) return setResults([]);
    try {
      const list = await api<SystemProduct[]>(`/products/search?q=${encodeURIComponent(text.trim())}`);
      if (current !== sequence.current) return;
      const exact = list.filter((product) => product.exact);
      if (pickExact && exact.length === 1) return pick(exact[0]);
      setResults(list);
      setActive(0);
    } catch {
      setResults([]);
    }
  }

  function pick(product: SystemProduct) {
    close();
    onPick(product);
  }

  return (
    <div className="relative">
      <input
        className="field-input"
        value={value}
        autoComplete="off"
        placeholder="Código, código de barras o nombre"
        aria-label="Producto"
        onChange={(event) => {
          onType(event.target.value);
          setResults([]);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => search(event.target.value, false), 250);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            clearTimeout(timer.current);
            if (results.length) pick(results[active]);
            else search(value, true);
          } else if (event.key === "ArrowDown" && results.length) {
            event.preventDefault();
            setActive((active + 1) % results.length);
          } else if (event.key === "ArrowUp" && results.length) {
            event.preventDefault();
            setActive((active - 1 + results.length) % results.length);
          } else if (event.key === "Escape") close();
        }}
        onBlur={close}
      />
      {results.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-panel shadow-2xl">
          {results.map((product, index) => (
            <li
              key={product.product_id}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(product);
              }}
              onMouseEnter={() => setActive(index)}
              className={cn("grid cursor-pointer grid-cols-[76px_1fr_auto] gap-3 px-3 py-2 text-xs", index === active && "bg-brand/15")}
            >
              <b className="text-info">{product.product_code}</b>
              <span>{product.product_name}</span>
              <span className="text-muted">{money(product.unit_price)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
