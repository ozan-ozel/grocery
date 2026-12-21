import { useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { type CatalogEntry } from "@/lib/store";
import { parseEntries, parseEntry, titleCase, type ParsedEntry } from "@/lib/entryParser";
import { isCloseMatch } from "@/lib/fuzzyMatch";
import { useFoodCatalog } from "@/hooks/useFoodCatalog";
import { useRevealAboveKeyboard } from "@/hooks/useVisualViewport";

type Props = {
  catalog: CatalogEntry[];
  onAdd: (name: string, qty: string) => void;
  isOnList: (name: string) => boolean;
};

// Collapsed default list length when the input is empty (catalog is already
// sorted most-bought-first — see mergeNearDuplicates in store.ts — so this
// is "en çok alınan"). "Tümünü göster" expands it to this same cap the old
// standalone Bul tab used, so browsing the full catalog is still possible.
const DEFAULT_SUGGESTIONS = 6;
const EXPANDED_SUGGESTIONS = 30;

export function AddItem({ catalog, onAdd, isOnList }: Props) {
  const [value, setValue] = useState("");
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // Distinguishes "the click that just focused the input" (onFocus already
  // opened the panel; a same-click toggle would instantly re-close it) from
  // a genuine second click on an already-focused input — the only way to
  // close the panel used to be clicking outside it, which felt like it
  // fought the page. Reset on a 0ms timeout so it's back to false by the
  // time any later, real click comes in.
  const justFocusedRef = useRef(false);

  // Once the user's actually searching, widen the pool beyond "stuff this
  // household has bought before" to the whole nutrition catalog — otherwise
  // a household with no purchase history for e.g. "yulaf ezmesi" never sees
  // it suggested even though it's a real, known product.
  const { foods: nutritionFoods } = useFoodCatalog();
  const searchCatalog = useMemo(() => {
    const historyNames = new Set(
      catalog.map((entry) => entry.name.toLocaleLowerCase("tr-TR"))
    );
    const nutritionOnly: CatalogEntry[] = nutritionFoods
      .filter((food) => !historyNames.has(food.name_tr.toLocaleLowerCase("tr-TR")))
      .map((food) => ({ name: food.name_tr, count: 0, lastAt: 0, lastQty: "" }));
    return [...catalog, ...nutritionOnly];
  }, [catalog, nutritionFoods]);

  // Turkish-aware casing so "İzmir"/"izmir" and "ŞEKER"/"şeker" match.
  // Substring matches come first; a typo like "maydonoz" isn't a substring
  // of "Maydanoz", so close-but-not-substring matches are appended after,
  // letting the user pick the correct spelling before it's ever committed
  // as a new item.
  const query = parseEntry(value).name.toLocaleLowerCase("tr-TR").trim();
  // Two or more items in the field ("süt artı ekmek"): the panel previews what
  // will be added instead of suggesting matches for the whole line.
  const entries = useMemo(() => parseEntries(value), [value]);
  const isMulti = entries.length > 1;
  const matches = useMemo(() => {
    // No query: "en çok alınan" must stay honest, so it's history-only —
    // a never-bought item can't claim to be most-bought.
    if (!query) return catalog;
    const substringMatches = searchCatalog.filter((entry) =>
      entry.name.toLocaleLowerCase("tr-TR").includes(query)
    );
    const fuzzyMatches = searchCatalog.filter(
      (entry) =>
        !substringMatches.includes(entry) &&
        isCloseMatch(query, entry.name.toLocaleLowerCase("tr-TR"))
    );
    return [...substringMatches, ...fuzzyMatches].filter(
      (entry) => entry.name.toLocaleLowerCase("tr-TR") !== query
    );
  }, [query, catalog, searchCatalog]);

  const visibleCount = query || expanded ? EXPANDED_SUGGESTIONS : DEFAULT_SUGGESTIONS;
  const suggestions = isMulti ? [] : matches.slice(0, visibleCount);

  // The suggestion panel drops below the input; on a phone the soft keyboard
  // can cover its lower half. Scrolls it above the keyboard as it opens and as
  // typing narrows it — never past the sticky list header, which the input
  // would otherwise be scrolled up underneath.
  useRevealAboveKeyboard(
    open && (isMulti || suggestions.length > 0),
    panelRef,
    inputRef,
    isMulti ? entries.length : suggestions.length,
    () =>
      document.querySelector("[data-sticky-header]")?.getBoundingClientRect()
        .bottom ?? 0,
  );

  function commit(items: ParsedEntry[]) {
    if (items.length === 0) return;
    for (const { name, qty } of items) onAdd(name, qty);
    setValue("");
    setActive(-1);
    setExpanded(false);
    // Close the suggestion panel instead of leaving it re-populated with
    // "en çok alınan" right after an add — on a short list that panel ate
    // most of the remaining screen. Focus stays on the input (not blurred)
    // so a fast multi-item add can keep typing the next name; onInput below
    // reopens the panel the moment a character lands.
    setOpen(false);
    inputRef.current?.focus();
  }

  // A suggestion is already a finished name, so it's added as is: parsing it
  // would read "dana kıyma yüzde 15 yağ" as an amount.
  function commitSuggestion(entry: CatalogEntry) {
    commit([{ name: titleCase(entry.name), qty: entry.lastQty }]);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" && suggestions.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp" && suggestions.length) {
      e.preventDefault();
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = suggestions[active];
      // Read the element directly: a fast typist can hit Enter before
      // the controlled value has flushed back through state.
      if (picked) commitSuggestion(picked);
      else commit(parseEntries((e.target as HTMLInputElement).value));
    } else if (e.key === "Escape") {
      setActive(-1);
      setOpen(false);
      inputRef.current?.blur();
    }
  }

  return (
    <div className="relative">
      <div className="relative">
        <Plus className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={value}
          placeholder="Ürün ekle"
          aria-label="Ürün ekle"
          autoComplete="off"
          className="pl-9 pr-9"
          onFocus={() => {
            setOpen(true);
            justFocusedRef.current = true;
            window.setTimeout(() => {
              justFocusedRef.current = false;
            }, 0);
          }}
          onClick={() => {
            if (justFocusedRef.current) return;
            setOpen((o) => !o);
          }}
          onBlur={() => {
            // Deferred so a suggestion's onMouseDown (which already
            // prevented default) still lands as a click before this closes
            // the list out from under it.
            window.setTimeout(() => setOpen(false), 0);
          }}
          onInput={(e: Event) => {
            setValue((e.target as HTMLInputElement).value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={onKeyDown as never}
          onPaste={(e: ClipboardEvent) => {
            // A single-line input drops line breaks, which would glue a pasted
            // list together; turn them into separators instead.
            const text = e.clipboardData?.getData("text") ?? "";
            if (!/[\r\n]/.test(text.trim())) return;
            e.preventDefault();
            const el = e.target as HTMLInputElement;
            const start = el.selectionStart ?? el.value.length;
            const end = el.selectionEnd ?? start;
            const line = text.trim().split(/\s*[\r\n]+\s*/).join(" + ");
            setValue(el.value.slice(0, start) + line + el.value.slice(end));
            setActive(-1);
            setOpen(true);
          }}
        />
        {value && (
          <button
            type="button"
            aria-label="Aramayı temizle"
            onMouseDown={(e: Event) => e.preventDefault()}
            onClick={() => {
              setValue("");
              setActive(-1);
              setOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground active:text-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>

      {open && isMulti && (
        <div
          ref={panelRef}
          className="absolute z-20 mt-1 w-full origin-top overflow-hidden rounded-md border border-border bg-card shadow-sm transition-[opacity,transform] duration-150 starting:scale-95 starting:opacity-0">
          <ul
            aria-label="Eklenecek ürünler"
            className="max-h-[min(18rem,calc(var(--visual-vh,100dvh)-15rem))] overflow-y-auto overscroll-contain py-1">
            {entries.map((entry) => (
              <li
                key={entry.name}
                className="flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm">
                <span className="min-w-0 break-words">{entry.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {isOnList(entry.name) ? "listede" : entry.qty}
                </span>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onMouseDown={(e: Event) => e.preventDefault()}
            onClick={() => commit(entries)}
            className="w-full border-t border-border px-3 py-2.5 text-center text-sm font-medium transition-colors hover:bg-accent active:bg-accent">
            {entries.length} ürünü ekle
          </button>
        </div>
      )}

      {open && suggestions.length > 0 && (
        <div
          ref={panelRef}
          className="absolute z-20 mt-1 w-full origin-top overflow-hidden rounded-md border border-border bg-card shadow-sm transition-[opacity,transform] duration-150 starting:scale-95 starting:opacity-0">
          {!query && (
            <p className="px-3 pb-1 pt-2 text-xs uppercase tracking-widest text-muted-foreground">
              En çok alınan
            </p>
          )}
          {/* Capped to the visible viewport too (15rem ≈ sticky header + input +
              this panel's own label/footer rows): with the keyboard up, a
              fixed 18rem list can be taller than the space above it. */}
          <ul className="max-h-[min(18rem,calc(var(--visual-vh,100dvh)-15rem))] overflow-y-auto overscroll-contain">
            {suggestions.map((entry, i) => {
              const already = isOnList(entry.name);
              return (
                <li key={entry.name}>
                  <button
                    type="button"
                    disabled={already}
                    onMouseDown={(e: Event) => e.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => commitSuggestion(entry)}
                    className={cn(
                      "flex w-full items-baseline justify-between px-3 py-2.5 text-left text-sm transition-colors",
                      already
                        ? "text-muted-foreground"
                        : i === active
                          ? "bg-accent"
                          : "bg-transparent active:bg-accent"
                    )}>
                    <span>{entry.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {already ? (
                        "listede"
                      ) : entry.count === 0 ? (
                        "besin listesi"
                      ) : (
                        <>
                          {entry.lastQty && (
                            <span className="mr-2">{entry.lastQty}</span>
                          )}
                          &times;{entry.count}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {!query && !expanded && matches.length > DEFAULT_SUGGESTIONS && (
            <button
              type="button"
              onMouseDown={(e: Event) => e.preventDefault()}
              onClick={() => setExpanded(true)}
              className="w-full border-t border-border px-3 py-2 text-center text-xs text-muted-foreground hover:text-foreground active:text-foreground">
              Tümünü göster
            </button>
          )}
        </div>
      )}
    </div>
  );
}
