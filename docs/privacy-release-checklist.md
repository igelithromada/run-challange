# Ochrana osobních údajů – kontrola před zveřejněním

Stránka /privacy je návrh, nikoli potvrzení souladu s GDPR. Větev je oddělená od ostré verze.

- Kontaktní e-mail pro právní informace poskytl provozovatel: pesakradek@seznam.cz (app/lib/privacyContact.ts). Je dostupný i osobám bez účtu. Potvrdit totožnost správce a vyzkoušet doručení a odpovědi.
- Zkontrolovat skutečné právní základy pro každý účel, oprávněné zájmy, případné údaje o zdraví (čl. 9), fotografie jiných osob a podmínky pro děti. Oprávnění zařízení není automaticky souhlas podle GDPR.
- Ověřit příjemce a smlouvy se zpracovateli, skutečné země zpracování, právní mechanismy předávání mimo EHP a možnost získat kopii záruk. Základní veřejné dokumenty: https://firebase.google.com/terms/data-processing-terms ; https://vercel.com/legal/dpa . Ověřit také smlouvy médií, map, geokódování, počasí a upozornění. Nevydávat existenci veřejných podmínek za potvrzení smluv pro projekt.
- Stanovit a ověřit dobu uchování včetně záloh, logů, limitů požadavků, zpětné vazby, úklidu médií, historie týmů a výzev. Kód deleteUserData ponechává historii členství a příspěvky aktivit; přezdívka účastníka je po výmazu nahrazena, identifikátory mohou zůstat. Neoznačovat je automaticky za anonymní.
- Ověřit data GPS měření, mapové požadavky třetích stran, lokální úložiště, analytiku a další netechnické ukládání. Weather geocoding ukládá souřadnicové klíče s expiresAt 30 dní; expirace v kódu není důkaz fyzického smazání.
- Zajistit postup pro žádosti subjektů (ověření totožnosti přiměřeně, přístup, oprava, výmaz, omezení, přenositelnost, námitka a lhůty). Export aktivit není úplný export údajů.
- Potvrdit automatizované rozhodování, informační povinnost k údajům od jiných osob a případné další povinnosti.
- Teprve po ověření dokončit formulace v /privacy, odstranit poznámky o návrhu a nasadit veřejnou verzi; ověřit dostupnost odkazů před registrací, z profilu a O projektu.

Právní podklady: https://eur-lex.europa.eu/legal-content/cs/TXT/?uri=CELEX%3A32016R0679 ; https://uoou.gov.cz/profesional/metodiky-a-doporuceni-pro-spravce/metodika-k-plneni-informacni-povinnosti-a-k-souvisejicim-ujednanim-vuci-zakaznikum .

- Podmínky /terms a potvrzení registrace jsou pracovní návrh. Po schválení změnit identifikátory TERMS_VERSION a PRIVACY_VERSION a odstranit označení návrhu. Archivovat přesné znění každé zveřejněné verze. API ukládá potvrzení seznámení a přijetí podmínek (nikoli souhlas GDPR) v users/{uid}/legal/registration. Práva subjektu údajů a případné skutečné souhlasy řešit odděleně. Zkontrolovat postup při změně podmínek pro stávající uživatele, věková pravidla a přiměřenou dobu uchování důkazu. Před nasazením ověřit i staré otevřené záložky (registrace bez verze bude odmítnuta, přihlášení zůstává stejné).

## Ověření zdrojového kódu a veřejných podmínek – 13. 12. 2026

- GPS: ActivityRecorder předává type, km a seconds; lokální obnova ukládá souhrn, ne seznam GPS bodů. Nezaměňovat měření aktivity se samostatně nahranými GPX trasami. WeatherCard posílá souřadnice serveru, který je posílá počasí/geokódování. Mapové dlaždice se načítají z tile.openstreetmap.org přímo.
- Média: /api/media/upload používá běžnou doručovací adresu image/upload, nikoli ověřený soukromý přístup. Předpokládat dostupnost při znalosti odkazu, dokud nebude ověřeno nastavení doručování. Plánované mazání média verze 2 po odpojení 1 den, nedokončené nahrání 3 dny, opakování při chybě; starší média mají režim kontroly. Není záruka okamžitého výmazu ani potvrzení vyprázdnění CDN/záloh.
- Firebase: veřejné podmínky https://firebase.google.com/terms/data-processing-terms a https://firebase.google.com/support/privacy/ popisují zpracování a mechanismy předávání. Ověřit konkrétní projekt, region, smluvní režim a uplatnění záruk.
- Vercel: https://vercel.com/legal/dpa (účinný 31. 3. 2026) v úvodu výslovně omezuje zpracovatelský dodatek na Pro a Enterprise. API nevrátilo tarif tohoto projektu. Pokud je na Hobby, nelze z tohoto dokumentu dovodit platnou smlouvu dle čl. 28; ověřit přímo u Vercelu, případně zvolit vhodný smluvní režim. Neměnit tarif bez rozhodnutí provozovatele.
- Cloudinary: https://cloudinary.com/gdpr/dpa (verze červen 2026) uvádí účinnost po uzavření objednávkového formuláře; ověřit, zda se vztahuje na konkrétní účet a bezplatný tarif. https://cloudinary.com/trust/subprocessors .
- Mapy a počasí: https://osmfoundation.org/wiki/Privacy_Policy ; https://open-meteo.com/en/terms (provozní logy mohou obsahovat souřadnice, deklarované odstranění jednotlivých logů po 90 dnech; poskytovatel uvádí vlastní roli správce). Ověřit skutečnou konfiguraci geokodéru a záruky přenosu.
- Děti: § 7 zákona č. 110/2019 Sb. a čl. 8 GDPR: hranice 15 let se týká souhlasu dítěte při nabídce služeb informační společnosti, nikoli automatické obecné hranice účtu. Viz https://uoou.gov.cz/verejnost/zakladni-prirucka-k-ochrane-udaju . Doporučení k rozhodnutí: buď služba pouze pro dospělé, nebo věkově přiměřený režim s posouzením způsobilosti, souhlasu rodiče tam, kde je nutný, a ochrany dítěte. Zatím žádné věkové omezení v kódu nezavádět bez rozhodnutí provozovatele.
- Žádosti: čl. 12 GDPR zpravidla do měsíce, při odůvodněném prodloužení informovat v původní lhůtě. Identitu ověřovat přiměřeně, neposílat export neověřené osobě, evidovat datum a výsledek; při výmazu zkontrolovat historii a externí úložiště. https://eur-lex.europa.eu/legal-content/CS/TXT/?uri=CELEX%3A32016R0679 .

## Zveřejnění informací v1 (13. 12. 2026)
Provozovatel požádal o nasazení a ponechání současného způsobu doručování fotografií. Uživatelé jsou výslovně upozorněni na dostupnost přímých odkazů a na nutnost oprávnění ke sdílení obsahu jiných osob. Dokument zveřejňuje skutečně známé informace; neprohlašuje neověřené smlouvy ani úplný výmaz za potvrzené. Nadále otevřeno: použitelná smlouva dle čl. 28 a záruky předávání pro konkrétní tarify (zejména hosting a média), přesné retenční lhůty a výmaz historických identifikátorů, posouzení právních základů a oprávněných zájmů, ochrana nezletilých a praktická kontrola žádostí. Věkové ustanovení nezavádí sběr data narození ani automatické ověření rodiče. Nezavádět nový placený tarif bez rozhodnutí provozovatele. Potvrzení se týká podmínek a seznámení s informacemi, nikoliv souhlasu s neověřenými přenosy.

## Doplňující smluvní kontrola 13. 12. 2026
- Vercel: obecné podmínky odkazují na DPA, ale aktuální DPA (úvod a čl. 4.1) vymezuje zpracovatelské pokrytí pro Pro/Enterprise. Připojené API týmu vrací identitu, nikoli tarif nebo individuální smlouvu. Pro Hobby vyžádat písemné potvrzení pokrytí čl. 28 GDPR, případně smlouvu; bez potvrzení nelze pokrytí prohlásit za ověřené. https://vercel.com/legal/dpa ; https://vercel.com/legal/terms
- Cloudinary: DPA z června 2026 je účinná po uzavření Order Form, trust stránka uvádí zakoupené předplatné. Zásady ochrany osobních údajů pro bezplatné účty nejsou samy dokladem zpracovatelské smlouvy. Vyžádat potvrzení či individuální DPA pro Free, včetně přenosů a subdodavatelů. https://cloudinary.com/gdpr/dpa ; https://cloudinary.com/trust ; https://cloudinary.com/privacy
- Firebase: aktuální přehled smluv odděluje Firestore/Auth v Google Cloud Platform (Cloud Data Processing Addendum) a Starter Tier (Starter Tier Additional Terms, čl. 5.1 odkazuje na DPA). Firebase Cloud Messaging má Firebase Data Processing and Security Terms. Ověřit konkrétní smluvní režim a projekt v konzoli; Starter Tier obsahuje též omezení na obchodní/profesní účel. https://firebase.google.com/terms ; https://cloud.google.com/terms/data-processing-addendum ; https://cloud.google.com/terms/starter-tier-additional-terms-of-service
- Smlouvy ani tarify nebyly změněny. Nebyla obdržena individuální potvrzení poskytovatelů. Nelze označit celé zpracování za vyhovující pouze na základě veřejných stránek.

## Zkrácení veřejné verze v2 (13. 12. 2026)
Veřejné informace byly zjednodušeny podle čl. 12 GDPR; technické detaily zůstávají výše. Zachováno upozornění na přístup k fotkám mimo komunitu při předání odkazu, předávání polohy, přetrvávající osobní údaje po výmazu a neověřené retenční lhůty a záruky. V1 archivována v commitu 69ceb33fd7bf0f834b0043fee009ea423712bc31 (app/privacy/page.tsx). Změněna pouze verze informací o soukromí, nikoli podmínky používání nebo způsob zpracování. Zkontrolovat informování stávajících členů při změně dokumentu; právní a smluvní otázky zůstávají otevřené.

## Jazyková úprava v3 (13. 12. 2026)
Upozornění na dostupnost fotografií mimo komunitu přeformulováno do přirozeného jazyka bez technických podrobností. Způsob doručování médií se nemění. Předchozí znění v2 je v commitu 25d8ed19b62a4be8fd01fb738a8b8f216883ee5e.

## Jazykové sjednocení v4 (13. 12. 2026)
Text sjednocen v přirozeném jazyce; upozornění na možné zpřístupnění fotografií mimo komunitu je součástí odstavce o sdílení. Zachovány podstatné informace o příjemcích, účelech, právních základech, době uchování a neověřených smluvních zárukách. Beze změny podmínek používání, zpracování dat či zabezpečení. Předchozí znění v3 v commitu b203d104b27cbbbc3e902fdfa780bc118a3bae94.

## Stručnější veřejné informace v5 (13. 12. 2026)
Zjednodušeny odstavce o příjemcích, poloze a právech a název kontaktního odkazu. Informace o rozsahu GPS záznamu přesunuta do rozbalitelných dalších informací. Zachována podstatná upozornění a právní informace; odkaz na správce nadále vyžaduje účet pro odeslání zprávy, veřejný e-mail je dostupný i bez něj. Beze změny zabezpečení, zpracování a podmínek používání. Předchozí znění v4 je v commitu 017f9b4c8ab63e09e98a3057cc05a04e519684c5.

## Stručnější další informace v6 (13. 12. 2026)
Zkrácena rozbalovací část veřejného dokumentu, ponechány právní základy, kritéria uchování a omezení ověření, externí příjemci, přenosy mimo EU a dostupné záruky, zdroje údajů a informace o automatizovaném rozhodování. Podrobnosti technické realizace zůstávají v interní dokumentaci; nic se nemění na skutečné funkčnosti, zabezpečení ani smluvních nedostatcích. Znění v5 je v commitu 161f8b0899209cb4e40de03e7bd02f43f9861063.

## Úprava formulace v7 (13. 12. 2026)
Z hlavního odstavce o komunitním sdílení odstraněna požadovaná formulace. Stručná informace o možné dostupnosti fotografií bez přihlášení ponechána u externích služeb; skutečné nastavení doručování fotografií se nemění. Předchozí znění je v commitu 5f07803ff47614100cad8a76744a1ef4a02540a1.

## Stručnější rozsah dalších informací v8 (13. 12. 2026)
Odstraněn technický popis rozsahu GPS záznamu, lhůty vyjádřeny kritérii uchování namísto interního stavu kontroly. Zachována pravdivá informace o přístupu k fotografiím bez přihlášení a o nepotvrzeném rozsahu záruk pro ostatní služby. Žádné změny zpracování, zabezpečení nebo smluv. Předchozí znění je v commitu 52ca0cbec2cbdef7386bc20b61d3511f21b127b7.
