import { useEffect, useId, useRef, useState } from "react";
import { api } from "../api";
import type { Airport } from "../types";

interface Props {
  label: string;
  value: string;
  onChange: (code: string) => void;
  required?: boolean;
}

/** Champ aéroport avec suggestions (code IATA, ville ou nom). */
export function AirportInput({ label, value, onChange, required }: Props) {
  const [text, setText] = useState(value);
  const [options, setOptions] = useState<Airport[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const timer = useRef<number>();

  useEffect(() => setText(value), [value]);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (text.length < 2 || text === value) {
      setOptions([]);
      return;
    }
    timer.current = window.setTimeout(() => {
      api.airports(text).then(setOptions).catch(() => setOptions([]));
    }, 200);
    return () => window.clearTimeout(timer.current);
  }, [text, value]);

  const pick = (a: Airport) => {
    onChange(a.code);
    setText(a.code);
    setOpen(false);
  };

  return (
    <label className="field airport">
      <span className="field__label">{label}</span>
      <input
        value={text}
        required={required}
        placeholder="Ville ou code, ex. IST"
        role="combobox"
        aria-expanded={open && options.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setActive(0);
          if (/^[A-Za-z]{3}$/.test(e.target.value)) onChange(e.target.value.toUpperCase());
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!open || !options.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((active + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((active - 1 + options.length) % options.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(options[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && options.length > 0 && (
        <ul className="airport__list" id={listId} role="listbox">
          {options.map((a, i) => (
            <li
              key={a.code}
              role="option"
              aria-selected={i === active}
              className={i === active ? "is-active" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(a);
              }}
            >
              <strong>{a.code}</strong> {a.city}, {a.country_name}
              <span className="airport__name">{a.name}</span>
            </li>
          ))}
        </ul>
      )}
    </label>
  );
}
