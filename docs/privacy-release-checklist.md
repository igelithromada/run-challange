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
