export default function TeamRules(){
  return <details className="running-points-rules tile">
    <summary>Jak fungují týmy</summary>
    <div className="running-rules-tables team-rules-copy">
      <dl>
        <dt>Členství</dt><dd>Můžeš být členem jednoho týmu.</dd>
        <dt>Výsledky</dt><dd>Počítají se všechny aktivity během členství, i mimo výzvy. Každý sport má vlastní součet.</dd>
        <dt>Týmové výzvy</dt><dd>Jeden člen přihlásí celý tým. Počítají se odpovídající aktivity od přihlášení do konce výzvy.</dd>
        <dt>Historie</dt><dd>Výkony zůstávají týmu i po odchodu člena. Úpravy a smazání aktivit se promítnou do součtů.</dd>
      </dl>
      <p>Každý záznam se počítá jednou. Průměrné tempo = celkový čas ÷ vzdálenost.</p>
    </div>
  </details>;
}
