import { BookOpen, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

// Kişisel Plan's citations: the list behind "Kaynakları göster" and the small
// badges that jump between a value, its explanation and its source.

// `href` is optional: a book citation (see SN4_SOURCE below) has no single
// page to link to, so it renders without the link affordance instead of
// pointing at a fabricated URL.
type Source = { label: string; href?: string; badge: string };

// Canonical, deduplicated sources — defined once and reused by every
// SOURCE_GROUPS entry that cites them. The same NCBI Endotext chapter
// (NBK278991) used to appear four times across groups with four different,
// independently-typed labels ("dietary treatment", "Mifflin-St Jeor ve
// aktivite katsayıları", "BMI ve bel çevresi", ...) for the exact same link —
// which reads as four different sources until you check the href, and one
// group's label could drift from another's on a future edit. One name, one
// object, referenced everywhere it's actually cited.
const NIDDK_SOURCE: Source = {
  label: "NIDDK Body Weight Planner",
  href: "https://www.niddk.nih.gov/bwp",
  badge: "NIDDK",
};
const ENDOTEXT_SOURCE: Source = {
  label: "NCBI Endotext: dietary treatment",
  href: "https://www.ncbi.nlm.nih.gov/books/NBK278991/",
  badge: "Endotext",
};
// The activity multipliers (1.4 / 1.55 / 1.7 / 1.9 / 2.1, mealPersonalization.ts)
// are PAL values, and PAL bands come from this report's Table 5.3 (sedentary or
// light 1.40-1.69, active 1.70-1.99, vigorous 2.00-2.40). The WHO
// physical-activity fact sheet cited here before gives exercise minutes, not
// PAL values.
const FAO_2004_SOURCE: Source = {
  label: "FAO/WHO/UNU (2004): Human energy requirements, Tablo 5.3 (PAL)",
  href: "https://www.fao.org/4/y5686e/y5686e07.htm",
  badge: "FAO 2004",
};
const DRI_SOURCE: Source = {
  label: "National Academies DRI tables",
  href: "https://www.ncbi.nlm.nih.gov/books/NBK545442/",
  badge: "DRI",
};
const HECTOR_2018_SOURCE: Source = {
  label: "Hector & Phillips (2018): protein during energy restriction",
  href: "https://pubmed.ncbi.nlm.nih.gov/29182451/",
  badge: "Hector 2018",
};
const ACSM_2016_SOURCE: Source = {
  label: "ACSM/AND/DC joint position stand: carbohydrate by training load",
  href: "https://pubmed.ncbi.nlm.nih.gov/26891166/",
  badge: "ACSM 2016",
};
// The one book source in this list — no href, since it's a physical/ebook
// citation rather than a single linkable page. Grounds the protein tiers'
// hypertrophy-plateau correction (DEC-031, nutrition-curriculum Gate 6 §7):
// SN4 places the plateau at ~1.6-1.7 g/kg, the bottom of the app's 1.6-2.2
// g/kg tier, not its upper half — see nutrition-curriculum's
// DECISION_LOGIC_SPECIFICATION.md §3.3. Other curriculum books exist
// (see nutrition-curriculum/03_PHASE_1_CURRICULUM_ANALYSIS/BOOK_ROLES.md)
// but don't back a currently-SHIPPED decision, so they're not cited here.
const SN4_SOURCE: Source = {
  label: "Jeukendrup & Gleeson, Sport Nutrition, 4. Baskı (2025)",
  badge: "SN4",
};
// Per-meal protein (0.3-0.4 g/kg per meal, DEC-033, shown on Yemek Planı's
// meal cards via occasionProteinTargetG). The book states the range verbatim
// (p. 44, repeated in Appendix C p. 431); Schoenfeld & Aragon is the primary
// study behind the 0.4 g/kg upper end.
const AS3_SOURCE: Source = {
  label: "Benardot, Advanced Sports Nutrition, 3. Baskı (2021), s. 44: öğün başı protein",
  badge: "AS3",
};
const SCHOENFELD_2018_SOURCE: Source = {
  label: "Schoenfeld & Aragon (2018): öğün başına protein dağılımı",
  href: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5828430/",
  badge: "Schoenfeld 2018",
};
// The 30-35 mL/kg baseline-fluid range is a clinical estimate, and Krause
// states it verbatim (16th ed., ch. 12, p. 218). DRI's Adequate Intake for
// total water is a fixed figure (3.7 L men / 2.7 L women, including water from
// food) rather than a per-kg rule, so DRI stays as context, not as the
// source of the range.
const KRAUSE_SOURCE: Source = {
  label: "Krause and Mahan's Food & the Nutrition Care Process, 16. Baskı (2023), s. 218: 30-35 mL/kg",
  badge: "Krause",
};
// "Sporlarımı gir" (src/lib/activityEnergy.ts): PAL = 1.1 + daily-life and
// sport increments, all from Krause 16e. The hour budgets behind the daily-life
// options and the 0.057 conversion of Appendix 10 are our derivations; the
// "Nasıl hesaplanıyor?" item says so.
const KRAUSE_PAL_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 24, Tablo 2.3: PAL bantları ve 1,1 + aktivite artışları yöntemi",
  badge: "Krause s. 24",
};
const KRAUSE_TABLE24_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 25, Tablo 2.4: günlük işler ve sporların saatlik PAL artışı",
  badge: "Krause s. 25",
};
const KRAUSE_APPX10_SOURCE: Source = {
  label: "Krause 16. Baskı (2023), s. 1064-1066, Ek 10: sporlarda hıza göre saatlik kalori",
  badge: "Krause Ek 10",
};
export const DETAIL_SOURCE_FEATURE = "Günlük yaşam ve spor (ayrıntılı yol)";
// During-exercise fluid (DEC-047), shown only with "Sporlarımı gir" sports.
const ACSM_2007_SOURCE: Source = {
  label: "Sawka ve ark., ACSM pozisyon bildirgesi: egzersiz ve sıvı yerine koyma (2007)",
  href: "https://pubmed.ncbi.nlm.nih.gov/17277604/",
  badge: "ACSM 2007",
};
const SN4_FLUID_SOURCE: Source = {
  label: "Jeukendrup & Gleeson, Sport Nutrition, 4. Baskı (2025), 9. bölüm, s. 330: egzersizde sıvı önerileri",
  badge: "SN4",
};
export const FLUID_SOURCE_FEATURE = "Spor sırasında sıvı";
const USDA_FDC_SOURCE: Source = {
  label: "USDA ARS, FoodData Central (kamu malı, CC0)",
  href: "https://fdc.nal.usda.gov/",
  badge: "USDA",
};
const TR_LABELS_SOURCE: Source = {
  label: "Paketli ve konserve ürünler: Türkiye'deki ürün etiketlerindeki değerler",
  badge: "Etiket",
};

// The 14 groups of "Alerjen grubu hariç tut" (src/lib/allergenClasses.ts).
const TR_ALLERGEN_SOURCE: Source = {
  label: "Türk Gıda Kodeksi, gıda etiketleme yönetmeliği (Resmî Gazete, 26.01.2017)",
  href: "https://www.resmigazete.gov.tr/eskiler/2017/01/20170126M1-6.htm",
  badge: "Mevzuat",
};
const EU_ALLERGEN_SOURCE: Source = {
  label: "AB 1169/2011 sayılı Tüzük, Ek II: alerjen listesi",
  href: "https://eur-lex.europa.eu/eli/reg/2011/1169/oj",
  badge: "AB 1169",
};
export const ALLERGEN_SOURCE_FEATURE = "Alerjen grupları";

const SOURCE_GROUPS: { feature: string; sources: Source[] }[] = [
  {
    feature: "Profil girdileri ve enerji planlama çerçevesi",
    sources: [NIDDK_SOURCE, ENDOTEXT_SOURCE],
  },
  {
    feature: "Bazal metabolizma, koruma ve hedef kalorisi",
    sources: [ENDOTEXT_SOURCE, NIDDK_SOURCE],
  },
  {
    feature: "Günlük aktivite seviyesi",
    sources: [FAO_2004_SOURCE],
  },
  {
    feature: DETAIL_SOURCE_FEATURE,
    sources: [KRAUSE_PAL_SOURCE, KRAUSE_TABLE24_SOURCE, KRAUSE_APPX10_SOURCE],
  },
  {
    feature: "Protein, yağ, karbonhidrat ve lif aralıkları",
    sources: [DRI_SOURCE, ENDOTEXT_SOURCE, HECTOR_2018_SOURCE, ACSM_2016_SOURCE, SN4_SOURCE],
  },
  {
    feature: "Öğün başına protein",
    sources: [AS3_SOURCE, SCHOENFELD_2018_SOURCE],
  },
  {
    feature: "BMI ve bel çevresi bağlamı",
    sources: [ENDOTEXT_SOURCE],
  },
  {
    // Own group rather than folded into the macro ranges. Krause is the
    // source of the 30-35 mL/kg range; DRI is listed second for its
    // fixed total-water Adequate Intake (see KRAUSE_SOURCE).
    feature: "Su ihtiyacı (temel sıvı)",
    sources: [KRAUSE_SOURCE, DRI_SOURCE],
  },
  {
    feature: FLUID_SOURCE_FEATURE,
    sources: [ACSM_2007_SOURCE, SN4_FLUID_SOURCE],
  },
  {
    // Not cited anywhere else on this page (no referrer anchor), so its
    // badges render as plain labels, not jump buttons.
    feature: "Besin değerleri",
    sources: [USDA_FDC_SOURCE, TR_LABELS_SOURCE],
  },
  {
    // Its badge sits in a card that is folded by default, so no jump back.
    feature: ALLERGEN_SOURCE_FEATURE,
    sources: [TR_ALLERGEN_SOURCE, EU_ALLERGEN_SOURCE],
  },
];

// Which (feature, badge) pairs in SOURCE_GROUPS have a real, already-visible
// anchor elsewhere on the page — gates "Kaynakları göster"'s left-hand
// jump-back button. A feature can cite more sources than are actually shown
// at its one referrer spot (e.g. "Profil girdileri..." cites both NIDDK and
// Endotext, but only the NIDDK badge is shown next to "Profil"), so jumping
// there for every citation under that feature would land on a location that
// doesn't actually display the badge just clicked. Deliberately eliminative,
// not inclusive: rather than sprinkling more badges around the page to
// manufacture a match for every citation, a citation with no genuine anchor
// just gets its jump-back disabled.
const REFERRER_EXACT_BADGES: Record<string, Set<string>> = {
  "Profil girdileri ve enerji planlama çerçevesi": new Set(["NIDDK"]),
  "Bazal metabolizma, koruma ve hedef kalorisi": new Set(["Endotext"]),
  "Günlük aktivite seviyesi": new Set(["FAO 2004"]),
  [DETAIL_SOURCE_FEATURE]: new Set(["Krause s. 25"]),
  "Protein, yağ, karbonhidrat ve lif aralıkları": new Set(["DRI"]),
  "BMI ve bel çevresi bağlamı": new Set(["Endotext"]),
  "Su ihtiyacı (temel sıvı)": new Set(["Krause"]),
  [FLUID_SOURCE_FEATURE]: new Set(["ACSM 2007"]),
};

export function SourceMap({
  highlightedGroup,
  registerRef,
  onJumpToReferrer,
}: {
  highlightedGroup: string | null;
  registerRef: (feature: string, el: HTMLDivElement | null) => void;
  onJumpToReferrer: (feature: string) => void;
}) {
  return (
    <div className="space-y-4 border-t border-border pt-3 text-xs">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <BookOpen className="size-4" /> Özellik kaynakları
      </div>
      {SOURCE_GROUPS.map(group => (
        <div
          key={group.feature}
          ref={el => registerRef(group.feature, el)}
          className={cn(
            "rounded-md border-t border-border pt-2 transition-colors duration-700",
            highlightedGroup === group.feature &&
              "jump-star border-t-transparent bg-signal/10 ring-1 ring-signal/40",
          )}>
          <p className="font-medium text-foreground">{group.feature}</p>
          <div className="mt-2 space-y-1.5">
            {group.sources.map(source => {
              const hasExactReferrer =
                REFERRER_EXACT_BADGES[group.feature]?.has(source.badge) ??
                false;
              return (
                <div
                  key={`${group.feature}-${source.badge}-${source.label}`}
                  className="flex overflow-hidden rounded-md border border-signal/70 shadow-sm">
                  {/* Left: jumps back up the page to where this source is
                      cited — same outlined/tinted weight as the citation
                      badges everywhere else (this is still a citation badge,
                      not a target-value one), separated from the right side
                      by a divider since both segments now share a
                      background. Disabled (not just hidden) when this exact
                      badge has no genuine anchor elsewhere on the page — see
                      REFERRER_EXACT_BADGES — so a click never lands somewhere
                      that doesn't actually show it. */}
                  {hasExactReferrer ? (
                    <button
                      type="button"
                      onClick={() => onJumpToReferrer(group.feature)}
                      title="Sayfada nerede kullanıldığını göster"
                      className="flex shrink-0 items-center border-r border-signal/70 bg-signal/10 px-1.5 py-1.5 text-[0.62rem] font-semibold uppercase tracking-wide text-signal transition-colors hover:bg-signal/20 active:bg-signal/20">
                      {source.badge}
                    </button>
                  ) : (
                    <span className="flex shrink-0 items-center border-r border-border bg-muted px-1.5 py-1.5 text-[0.62rem] font-semibold uppercase tracking-wide text-muted-foreground">
                      {source.badge}
                    </span>
                  )}
                  {/* Right: opens the actual citation — lighter background
                      than the left's page-nav segment (bg-signal/10) so the
                      two actions read as visually distinct at a glance, not
                      just via the divider and font weight. */}
                  {source.href ? (
                    <a
                      className="flex flex-1 items-center gap-1.5 bg-background px-1.5 py-1.5 text-foreground/80 transition-colors hover:bg-signal/10 hover:text-signal active:bg-signal/10 active:text-signal"
                      href={source.href}
                      target="_blank"
                      rel="noreferrer">
                      <span className="flex-1">{source.label}</span>
                      <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                    </a>
                  ) : (
                    // A book citation: no single linkable page, so this
                    // renders as plain text instead of a link — no
                    // ExternalLink icon, which would promise a tap target
                    // that isn't there.
                    <span className="flex flex-1 items-center bg-background px-1.5 py-1.5 text-foreground/80">
                      {source.label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// Same look as SourceBadge, but a clickable jump to that citation's entry in
// "Kaynakları göster" — used inline in "Nasıl hesaplanıyor?" so a formula
// claim visibly traces back to a real source instead of a bare parenthetical
// like "(DRI)".
export function SourceBadgeLink({
  label,
  feature,
  onJump,
}: {
  label: string;
  feature: string;
  onJump: (feature: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onJump(feature)}
      className="inline-flex shrink-0 items-center rounded border border-signal/70 bg-signal/10 px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-signal shadow-sm transition-colors hover:bg-signal/20 active:bg-signal/20">
      {label}
    </button>
  );
}

// Same jump-badge idea as SourceBadgeLink, but pointing the other way: up to
// the actual value in "Günlük hedeflerin" that this formula line produces,
// instead of down to a citation. The app's palette has exactly one accent
// (--color-signal) — introducing a second hue for "the other kind of link"
// would break that, and the one spare token that looks like a second color
// (--color-secondary) is actually a near-background neutral, illegible here.
// So this stays signal-colored but *filled* (solid bg, white text) instead
// of SourceBadgeLink's outlined/tinted style — a different weight, not a
// different hue, so it's still visually distinct if a source highlight is
// fading at the same time.
export function TargetBadgeLink({
  label,
  onJump,
}: {
  label: string;
  onJump: (label: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onJump(label)}
      className="inline-flex shrink-0 items-center rounded border border-signal bg-signal px-1.5 py-0.5 text-[0.62rem] font-semibold uppercase tracking-wide text-white shadow-sm transition-colors hover:bg-signal/90 active:bg-signal/90">
      ↑ {label}
    </button>
  );
}
