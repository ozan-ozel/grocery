import { useState } from "react";
import { useDetailsTransition } from "@/hooks/useDetailsTransition";
import { SourceBadgeLink, TargetBadgeLink, DETAIL_SOURCE_FEATURE } from "@/components/PlanSources";
import { PlanDisclosure } from "@/components/PlanDisclosure";

// "Nasıl hesaplanıyor?": the formulas behind the targets, each with jumps to its
// source and to the value it produces.
export function PlanCalculationNotes({
  onJumpToSource,
  onJumpToTarget,
}: {
  onJumpToSource: (feature: string) => void;
  onJumpToTarget: (label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const transition = useDetailsTransition<HTMLElement>();
  return (
    <PlanDisclosure
      title="Nasıl hesaplanıyor?"
      icon="i"
      iconClassName="font-serif text-xs font-bold italic leading-none"
      bodyClassName="space-y-2 text-xs text-muted-foreground"
      open={open}
      onOpenChange={setOpen}
      transition={transition}>
      <ul className="space-y-2.5">
        <li>
          <span className="font-medium text-foreground">
            Bazal metabolizma (BMR):
          </span>{" "}
          Mifflin-St Jeor formülü — 9.99×Kilo + 6.25×Boy − 4.92×Yaş, artı
          denklem seçimine göre erkek katsayısı (+5) ya da kadın katsayısı
          (−161).
          <div className="mt-1 flex flex-wrap gap-1">
            <SourceBadgeLink
              label="Endotext"
              feature="Bazal metabolizma, koruma ve hedef kalorisi"
              onJump={onJumpToSource}
            />
          </div>
        </li>
        <li>
          <span className="font-medium text-foreground">
            Koruma kalorisi:
          </span>{" "}
          BMR × aktivite katsayısı — Hareketsiz için 1.4, Az aktif 1.55,
          Orta aktif 1.7, Aktif 1.9, Çok aktif 2.1 ("Günlük aktivite"
          seçimine göre).
          <div className="mt-1 flex flex-wrap gap-1">
            <SourceBadgeLink
              label="Endotext"
              feature="Bazal metabolizma, koruma ve hedef kalorisi"
              onJump={onJumpToSource}
            />
            <SourceBadgeLink
              label="FAO 2004"
              feature="Günlük aktivite seviyesi"
              onJump={onJumpToSource}
            />
            <TargetBadgeLink label="Koruma" onJump={onJumpToTarget} />
          </div>
        </li>
        <li>
          <span className="font-medium text-foreground">
            Ayrıntılı yol (Sporlarımı gir):
          </span>{" "}
          aktivite katsayısı 1,1 (bazal metabolizma + sindirim payı) +
          sporsuz günün artışı + sporların artışı. Spor artışı = saatlik
          artış × haftalık saat ÷ 7. Günlük işlerin ve sporların saatlik
          artışları Krause'un tablolarından; sporsuz gün seçeneklerindeki
          saat dağılımları ve Ek 10'daki kalorilerin bu artışa çevrilmesi
          (0,057 × (MET − 1), kitabın kendi tablosundan türetilmiş oran)
          bizim varsayımımızdır. Krause'un yöntemi kendi enerji
          denklemi içindir; burada Mifflin-St Jeor BMR ile çarpılması bir
          yaklaşımdır. Protein ve karbonhidrat kuralları, toplam katsayıya
          en yakın seviyeye göre uygulanır.
          <div className="mt-1 flex flex-wrap gap-1">
            <SourceBadgeLink
              label="Krause s. 24"
              feature={DETAIL_SOURCE_FEATURE}
              onJump={onJumpToSource}
            />
            <SourceBadgeLink
              label="Krause s. 25"
              feature={DETAIL_SOURCE_FEATURE}
              onJump={onJumpToSource}
            />
            <SourceBadgeLink
              label="Krause Ek 10"
              feature={DETAIL_SOURCE_FEATURE}
              onJump={onJumpToSource}
            />
            <TargetBadgeLink label="Koruma" onJump={onJumpToTarget} />
          </div>
        </li>
        <li>
          <span className="font-medium text-foreground">
            Günlük enerji hedefi:
          </span>{" "}
          Kademeli kilo kaybında koruma −400 kcal, kilo alma/performansta
          +250 kcal; kilomu korumak seçiliyse değişmez. Hedef hiçbir zaman
          1200 kcal'in altına inmez.
          <div className="mt-1 flex flex-wrap gap-1">
            <TargetBadgeLink
              label="Günlük enerji"
              onJump={onJumpToTarget}
            />
          </div>
        </li>
        <li>
          <span className="font-medium text-foreground">
            Protein / Yağ / Karbonhidrat / Lif aralıkları:
          </span>{" "}
          yağ hedef kalorinin %20-35'i; karbonhidrat, aktivite seviyesine
          göre kilo başına 3-12g (kalori hedefinden bağımsız); protein
          kilo başına 1.2g (temel), 1.6g (aktif/çok aktif ya da kilo
          alma hedefinde) veya 2.0g (kilo verme hedefinde, kas kütlesini
          korumak için); lif her 1000 kcal için ~14g.
          <div className="mt-1 flex flex-wrap gap-1">
            <SourceBadgeLink
              label="DRI"
              feature="Protein, yağ, karbonhidrat ve lif aralıkları"
              onJump={onJumpToSource}
            />
            <SourceBadgeLink
              label="Hector 2018"
              feature="Protein, yağ, karbonhidrat ve lif aralıkları"
              onJump={onJumpToSource}
            />
            <SourceBadgeLink
              label="ACSM 2016"
              feature="Protein, yağ, karbonhidrat ve lif aralıkları"
              onJump={onJumpToSource}
            />
            <TargetBadgeLink label="Protein" onJump={onJumpToTarget} />
            <TargetBadgeLink label="Yağ" onJump={onJumpToTarget} />
            <TargetBadgeLink
              label="Karbonhidrat"
              onJump={onJumpToTarget}
            />
            <TargetBadgeLink label="Lif" onJump={onJumpToTarget} />
          </div>
        </li>
      </ul>
      <p>
        Bu sonuçlar klinik ölçüm veya tıbbi tavsiye değildir. İlaç, kronik
        hastalık, gebelik, emzirme veya yeme bozukluğu durumlarında
        diyetisyen ya da hekimle görüş.
      </p>
    </PlanDisclosure>
  );
}
