# ROOM AI STUDIO — komerční připravenost

Tento dokument odděluje implementované funkce od podmínek, které je nutné splnit před veřejným placeným vydáním. Zelený CI build sám o sobě neznamená, že je aplikace připravena na prodej.

## Produktové vymezení

ROOM AI STUDIO je samostatný návrhový pracovní prostor pro interiéry v prohlížeči. Uživatel založí místnost nebo vyjde ze šablony, upraví její rozměry a stavební prvky, rozmístí nábytek ve 2D a 3D, uloží projekt do cloudu a připraví technický půdorys, inventář nebo 3D export.

Nástroj je určen pro:
- návrh a vizualizaci interiérů,
- přípravu dispozičních variant,
- orientační půdorysy a soupis prvků,
- prezentaci návrhu klientovi,
- předání scény do Blenderu pro lokální render.

Nástroj není certifikovaný CAD/BIM systém, autorizovaná stavební dokumentace, statický výpočet ani náhrada odborného zaměření skutečné stavby.

## Implementováno

- 2D půdorys s proporční geometrií, rozměrovými popisy a severkou.
- Čtyři obvodové stěny a kreslení vnitřních příček s přichytáváním.
- Dveře a okna se skutečnými otvory ve 3D, editovatelnou šířkou, výškou, polohou a parapetem.
- 3D řez místností a režim všech stěn.
- Povrchy stěn: omítka, cihla, beton, dřevo a sklo; podlaha: dub, dlažba, beton a koberec.
- Katalog 12 procedurálních modelů s hledáním a filtrováním.
- Šablony: obývací pokoj, ložnice, pracovna a jídelna.
- AI architekt s bezpečnými akcemi pro nábytek, příčky, dveře, okna, rozměry a podlahu.
- Undo/redo, automatické ukládání, projekty v cloudu a lokální záloha.
- JSON a ZIP projektové archivy, SVG půdorys, CSV inventář a GLB export.
- Bezplatný lokální renderovací balíček pro Blender Cycles.

## Před placeným veřejným vydáním

### P0 — důvěryhodnost, práva a bezpečnost

- [ ] Rozhodnout, zda bude zdrojový repozitář privátní, nebo zda bude produkt záměrně open-source. Aktuální GitHub repozitář je veřejný. Veřejný zdrojový kód sám o sobě není automaticky licencí k jeho kopírování, ale obchodní model a přístup k repozitáři musí být vědomé rozhodnutí.
- [ ] Doplnit licenční strategii pro vlastní kód, procedurální modely, ikony, fonty, HDRI, textury a veškeré importované modely.
- [ ] Prověřit upozornění v `MODEL_LICENSE.md`: VRoid sample avatar má upstream podmínky, které je nutné ověřit podle přesného souboru před komerčním použitím. Nepřenášet jej do placeného balíčku bez ověření práv.
- [ ] Zveřejnit zásady ochrany osobních údajů, podmínky používání, pravidla mazání účtu a projektů a informace o zpracovatelích dat (AI gateway, databáze, úložiště, analytika).
- [ ] Ověřit RLS, soukromé soubory, autorizaci každé operace a izolaci mezi dvěma skutečnými uživateli.
- [ ] Omezit velikost projektů, počet projektů, velikost scén, počet GLB modelů a frekvenci AI požadavků podle účtu.
- [ ] Ošetřit chyby cloud save/load, expiraci tokenu, výpadek sítě, konflikt souběžných změn a obnovu ze zálohy.

### P1 — kvalita produktu

- [ ] Kompletní ruční QA v Chrome, Edge, Firefox a Safari na desktopu.
- [ ] Otestovat dotykové ovládání na tabletu a telefonu; přesné kreslení stěn je primárně desktopový workflow.
- [ ] Otestovat klávesnici, focus, kontrast, čtečku obrazovky a přístupnost ovládacích prvků.
- [ ] Otestovat velké scény, WebGL context loss/recovery, pomalé GPU a velké importované GLB soubory.
- [ ] Ověřit 3D render na skutečné scéně v Blenderu, nejen vytvoření ZIP balíčku.
- [ ] Prověřit realistické umístění a kolize nábytku, průchodové šířky a kolize dveří s nábytkem.
- [ ] Přidat spolehlivý výběr, přesun a editaci rozměrů všech typů prvků v 2D i 3D.
- [ ] Ověřit přesnost výstupů SVG, CSV a GLB na více velikostech místností a neobvyklých geometriích.

### P2 — monetizace a provoz

- [ ] Navrhnout tarify až po rozhovorech s cílovými uživateli a testu ochoty platit.
- [ ] Implementovat předplatné a serverovou kontrolu oprávnění; samotné skrytí tlačítek ve frontendu nestačí.
- [ ] Rozlišit limity podle plánu: počet projektů, cloudové úložiště, importy, AI kredity a render/export funkce.
- [ ] Připravit fakturaci, zrušení předplatného, neúspěšné platby, daňové doklady a refundace.
- [ ] Přidat onboarding, vzorové projekty, nápovědu, reporting chyb a kontaktní podporu.
- [ ] Připravit monitoring dostupnosti, auditní log důležitých akcí, zálohování a plán obnovy.
- [ ] Vytvořit obchodní stránku, ukázkové návrhy, video ukázku a jasné vymezení toho, co software garantuje a negarantuje.

## Doporučené produktové balíčky (bez cen)

| Balíček | Zaměření | Možné limity |
|---|---|---|
| Starter | Vyzkoušení a osobní návrhy | Málo projektů, lokální exporty |
| Pro | Aktivní návrháři a freelanceři | Více cloudových projektů, GLB import, AI a prezentace |
| Studio | Malé interiérové firmy | Sdílení projektů, týmové účty, klientské prezentace a správa týmu |

Přesné ceny, limity a funkce se mají stanovit až podle nákladů na AI, úložiště, podporu a výsledků rozhovorů se zákazníky. Není rozumné slíbit „neomezené AI“ nebo neomezené cloudové úložiště bez vyčíslení provozních nákladů.

## Aktuální release gate

Automatické testy, TypeScript a produkční build se kontrolují přes GitHub Actions. Ruční QA přihlášeného uživatele a skutečný render v Blenderu zůstávají samostatné kroky. Dokud nejsou provedené, produkt nesmí být označen jako plně otestované komerční vydání.
