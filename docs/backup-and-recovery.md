# Provozní plán zálohování a obnovy – Dolní Lhota v pohybu

Tento postup **není spuštěná záloha**. Nevyžaduje ukládání tajemství do GitHubu, nezapíná placené služby a nemění produkční databázi. Zálohy skutečných účtů a jejich aktivit musí být pod kontrolou provozovatele; neukládat je do repozitáře, veřejných URL ani do workflow artefaktů.

## 1. Co zálohovat

| Zdroj | Obsah | Postup |
|---|---|---|
| Firebase Firestore (`dolni-lhota-run`) | Uživatelé, záznamy, podkolekce GPS/komentářů, týmy, výzvy, nastavení, historie, notifikace | Spravovaný export celé databáze do privátního Cloud Storage bucketu nebo spravované zálohy Firestore |
| Firebase Authentication | UID, přihlašovací účty, metadata a podle oprávnění hashe hesel | Firebase CLI `auth:export`; export chránit šifrováním, přístupy a odděleným uložením parametrů hashování |
| Cloudinary | Originály fotek, profilové fotky a nahrané GPX soubory (raw assets) | Automatické zálohy na účtu, existující soubory zahrnout po ověření prostoru a oprávnění; ověřit obnovu raw GPX |
| GitHub | Aplikace, konfigurace pravidel, indexy, testy | Historie commitů; produkční větev `feature/team-challenges` |
| Vercel, DNS, Resend | Konfigurace služeb, nikoli kopie tajemství | Evidovat názvy proměnných, DNS záznamy a vlastnictví domény; tajemství v privátním správci hesel |

## 2. Doporučený interval

Denně, pokud je dostupná spravovaná záloha za přijatelný tarif, jinak nejméně jednou týdně a před velkou změnou. Navržené uchování 14–30 dnů po zhodnocení kapacity, soukromí a nákladů. Zálohy mají mít omezené přístupy; při obnově znovu respektovat účty a data, která byla mezitím smazána.

## 3. Záloha Firestore a Auth

- Oficiální postup Firestore: https://firebase.google.com/docs/firestore/manage-data/export-import
- Oficiální postup Auth: https://firebase.google.com/docs/auth/import-export-users-cli
- Cloudinary: https://cloudinary.com/documentation/backups_and_version_management

Spravovaný Firestore export vyžaduje odpovídající Google Cloud oprávnění, účtování a privátní bucket ve vhodném umístění. Export je zpoplatňován podle počtu exportovaných dokumentů. Před zapnutím ověřit tarif, náklady a přístupy. Název bucketu neurčuje aplikace; nevytvářet veřejný bucket. V konzoli zvolit celý projekt/databázi, nikoli pouze rodičovské kolekce.

Příklad ručního exportu po přihlášení oprávněného správce a vytvoření **privátního bucketu** (doplnit vlastní název a datum):

```sh
gcloud firestore export gs://SOUKROMY_BUCKET/firestore/YYYY-MM-DD --project=dolni-lhota-run
firebase auth:export /SIFROVANA_SLOZKA/auth-YYYY-MM-DD.json --format=json --project dolni-lhota-run
```

Uložit identifikátor dokončeného exportu, datum, projekt, commit produkce, počty dokumentů/účtů a verzi konfigurace. Nezapisovat hesla, hashe ani klíče do běžných provozních logů. Samostatně zkontrolovat, že inventář Cloudinary zahrnuje originální obrázky i GPX.

## 4. Bezpečné obnovení

1. **Nikdy neimportovat zálohu jako první krok přímo do produkce.** Vytvořit samostatný testovací Firebase projekt s omezenými přístupy (nebo použít lokální emulátor pro test syntetických dat).
2. Obnovit Firestore z identifikátoru dokončeného exportu do testovací databáze dle dokumentace. Obnovit Firebase Auth se zachováním UID a původním hashovacím nastavením dle oficiálního návodu; uchovávat hashovací parametry odděleně a bezpečně. Pokud hash není dostupný, připravit obnovu hesel.
3. Na testovacím projektu nepoužívat produkční Resend, Cloudinary write credentials, VAPID ani cron. Zakázat doručování oznámení, plánovače a mazací úlohy. Ověřit pravidla Firestore, indexy a ochranu přístupů z konkrétního commitu.
4. Spustit kontrolu obnovené kopie. Skript je jen pro čtení, vypíše souhrnné počty a odmítá projekt `dolni-lhota-run`.

```sh
node scripts/check-restored-data.mjs --project TESTOVACI_PROJEKT --isolated-restore
```

Při lokálním emulátoru s testovacími daty:
```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node scripts/check-restored-data.mjs --project demo-run-challenge
```

5. Porovnat počty se zálohou, zkontrolovat UID, náhodný vzorek tras a médií, osobní a týmové výsledky, přihlášení pomocí testovacích účtů, pravidla a správnost přepočtů. Skript ověřuje chybějící vazby profilu a GPS poddokumenty; nenahrazuje kontrolu Cloudinary, skutečné doručení e-mailu nebo pohled na mapu.
6. Teprve po ověřené obnově a rozhodnutí správce naplánovat produkční obnovu. Zastavit zápisy a plánovače, zaznamenat aktuální stav před zásahem; nikdy nepřepsat novější záznamy bez vyřešení rozdílu. Produkční návrat na předchozí commit Vercel nezmění data Firestore a sám o sobě neobnoví smazaná data.
7. Po obnově ověřit, že obnovená čekající upozornění/úlohy nepůjdou hromadně znovu, a že dříve vymazané účty či média nebyly zpřístupněny.

## 5. Předstartovní kontrola

- Zkontrolovat nasazená pravidla a indexy Firestore, nikoli jen jejich soubory v GitHubu.
- Produkční přihlášení testovacím účtem, neplatná registrace, přístup běžného účtu a správce.
- Praktický test GPS při zamknutí telefonu v APK a v PWA; v prohlížeči nelze garantovat nepřerušené GPS na pozadí. Simulace ověřuje zálohu a návrat, ne skutečné schopnosti konkrétního telefonu.
- Zapsat aktivitu offline, obnovit připojení, potvrdit právě jeden záznam a správný přepočet.
- Doručit test upozornění na vlastní zařízení a ověřit skutečný běh plánovače. Push provider nemůže garantovat právě jeden příjem mezi odesláním a uložením potvrzení při havárii.
- Zaznamenat stav vyzkoušené obnovy, datum a kdo má přístup k zálohám.


## 6. Automatické ověření obnovitelnosti
Workflow GitHub Actions spouští samostatnou zkoušku s **výhradně syntetickými daty**: založení účtu, soukromého a veřejného profilu, aktivity včetně GPS poddokumentu; export obou emulátorů; nová instance emulátorů; import a kontrola počtů, vztahů, hodnot a GPS. Export dočasně existuje pouze na testovacím runneru, po zkoušce se odstraní. Produkční pravidla, účty, Cloudinary ani fakturační nastavení se nemění. Zkouška nezaručuje dostupnost skutečné produkční zálohy: tu je nutné zřídit a ověřit odděleně podle bodů 1–5.

## 7. Kontrola vydání
Před zveřejněním změny vytvořit testovací větev, nechat proběhnout TypeScript, ESLint (bez chyb, nejvýše dosavadní počet varování), jednotkové a emulátorové testy, vizuální a interaktivní test v Chromium, zkoušku obnovy a produkční build. Do produkce posunout pouze stejný ověřený commit. Automatické blokování přímých pushů a přiřazení produkční domény je samostatné nastavení GitHub/Vercel; samotný workflow je nevynucuje.
